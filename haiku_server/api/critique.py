# AIによる俳句添削機能の中心ロジック。
#
# 構成:
#  1. 投稿文を埋め込みベクトル化する(get_embedding)
#  2. CritiqueExample(俳句の先生による本物の添削例 + それを元にAIが生成した
#     類似例。どちらもadmin画面から手入力したもの)の中から、埋め込みの
#     コサイン類似度が高いものを数件選ぶ(find_similar_examples)
#  3. それらを「参考にする添削例」としてプロンプトに含め、LLMに添削させる
#     (generate_critique)
#
# ライブラリは`openai`SDKを新規に追加せず、既存の依存である`requests`で
# OpenAIのREST APIを直接呼ぶ(依存関係を増やさないため。2026年12月の
# 依存パッケージ監査時の方針に合わせている)。
# 将来Anthropic/Gemini等に切り替えたくなった場合は、この3関数
# (get_embedding / _chat_completion / のAPI呼び出し部分)だけを
# 差し替えればよいように、呼び出し元(views.py)からは
# generate_critique(haiku_text)という1つの関数だけを使う形にしている。

import json
import math

import requests
from django.conf import settings

OPENAI_API_BASE = 'https://api.openai.com/v1'

# コスト優先(個人開発・低コスト重視の方針に合わせる)の既定モデル。
# 必要なら環境変数ではなくsettings.py側で上書きできるようにしてある。
# (実際に使われる既定値はsettings.OPENAI_CRITIQUE_MODEL/OPENAI_EMBEDDING_MODEL
#  側。ここでの値はそちらが万一未定義の場合だけのフォールバック)
DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small'
DEFAULT_CHAT_MODEL = 'gpt-6-luna'

# 参考例として一度に提示する件数
DEFAULT_TOP_K = 4

REQUEST_TIMEOUT_SECONDS = 20


class CritiqueError(Exception):
  """添削生成に失敗した場合にまとめて投げる例外。
  (APIキー未設定・外部APIのネットワークエラー・想定外のレスポンス形式などを
   views.py側で区別せず一律502として扱えるようにしている)"""


def _error_detail(res):
  """OpenAI APIのエラーレスポンスから、人間が読める理由を取り出す。
  (requests.HTTPErrorの文字列表現は'400 Client Error: Bad Request for url: ...'
   のようにステータスコードだけで、肝心の理由(どのパラメータが不正か等)が
   含まれないため、原因調査のためにレスポンスボディの'error.message'を
   別途取得する)"""
  try:
    return res.json()['error']['message']
  except (ValueError, KeyError, TypeError):
    return getattr(res, 'text', '')[:200] or f'HTTP {res.status_code}'


def _api_key():
  api_key = getattr(settings, 'OPENAI_API_KEY', '')
  if not api_key:
    raise CritiqueError(
        'OPENAI_API_KEYが設定されていません。.envに追加してください。'
    )
  return api_key


def _headers():
  return {
      'Authorization': f'Bearer {_api_key()}',
      'Content-Type': 'application/json',
  }


def get_embedding(text):
  """textを埋め込みベクトル(float のリスト)に変換する。"""
  model = getattr(settings, 'OPENAI_EMBEDDING_MODEL', DEFAULT_EMBEDDING_MODEL)
  try:
    res = requests.post(
        f'{OPENAI_API_BASE}/embeddings',
        headers=_headers(),
        json={'model': model, 'input': text},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    res.raise_for_status()
    return res.json()['data'][0]['embedding']
  except requests.HTTPError as err:
    raise CritiqueError(f'埋め込みの取得に失敗しました: {_error_detail(res)}') from err
  except requests.RequestException as err:
    raise CritiqueError(f'埋め込みの取得に失敗しました: {err}') from err
  except (KeyError, IndexError, ValueError) as err:
    raise CritiqueError(f'埋め込みAPIのレスポンス形式が想定外です: {err}') from err


def _cosine_similarity(a, b):
  if len(a) != len(b):
    return 0.0
  dot = sum(x * y for x, y in zip(a, b))
  norm_a = math.sqrt(sum(x * x for x in a))
  norm_b = math.sqrt(sum(y * y for y in b))
  if norm_a == 0 or norm_b == 0:
    return 0.0
  return dot / (norm_a * norm_b)


def find_similar_examples(query_embedding, top_k=DEFAULT_TOP_K):
  """CritiqueExampleのうち、query_embeddingとコサイン類似度が高い順に
  top_k件を返す。埋め込み未計算(embeddingがNoneや壊れたJSON)の行は
  静かに除外する。

  件数が少ないうち(個人開発の規模)は全件をPythonでスキャンしても
  十分速いため、専用のベクトルDB(pgvector等)は導入しない。
  """
  # 循環import回避のため関数内でimport
  from .models import CritiqueExample

  scored = []
  queryset = CritiqueExample.objects.exclude(embedding__isnull=True).exclude(embedding='')
  for example in queryset:
    try:
      embedding = json.loads(example.embedding)
    except (TypeError, ValueError):
      continue
    score = _cosine_similarity(query_embedding, embedding)
    scored.append((score, example))

  scored.sort(key=lambda pair: pair[0], reverse=True)
  return [example for _, example in scored[:top_k]]


def _build_messages(haiku_text, examples):
  system = (
      'あなたは経験豊富な俳句の先生です。生徒が詠んだ俳句を、実際の'
      '添削例の方針や粒度に合わせて丁寧に添削してください。'
      '季語・季節感、字余り・字足らず、表現の重複や冗長さ、'
      'もっと良い言葉選びがないか、といった観点を踏まえてください。'
  )

  example_blocks = []
  for ex in examples:
    block = f'原句: {ex.original_text}\n添削後: {ex.corrected_text}'
    if ex.explanation:
      block += f'\n講評: {ex.explanation}'
    example_blocks.append(block)

  parts = []
  if example_blocks:
    parts.append('【参考にする添削例】\n' + '\n\n'.join(example_blocks))
  parts.append(f'【添削してほしい句】\n{haiku_text}')
  parts.append(
      '参考例と同じような添削の方針・文体で、この句について'
      '「添削後の句」と、その理由を述べる「講評」の2つを示してください。'
  )

  return [
      {'role': 'system', 'content': system},
      {'role': 'user', 'content': '\n\n'.join(parts)},
  ]


def _chat_completion(messages):
  model = getattr(settings, 'OPENAI_CRITIQUE_MODEL', DEFAULT_CHAT_MODEL)
  try:
    res = requests.post(
        f'{OPENAI_API_BASE}/chat/completions',
        headers=_headers(),
        # gpt-6-luna等の推論系モデルはtemperatureパラメータを受け付けず
        # (指定すると400 Bad Requestになる)、常定値のまま使う必要があるため、
        # temperatureは指定しない。
        json={'model': model, 'messages': messages},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    res.raise_for_status()
    return res.json()['choices'][0]['message']['content']
  except requests.HTTPError as err:
    raise CritiqueError(f'添削の生成に失敗しました: {_error_detail(res)}') from err
  except requests.RequestException as err:
    raise CritiqueError(f'添削の生成に失敗しました: {err}') from err
  except (KeyError, IndexError, ValueError) as err:
    raise CritiqueError(f'添削APIのレスポンス形式が想定外です: {err}') from err


def generate_critique(haiku_text, top_k=DEFAULT_TOP_K):
  """haiku_text(ユーザが添削してほしい句)に対するAI添削を1つの文字列で返す。
  内部で、保存済みのCritiqueExampleから似ている例を探して参考にする。"""
  query_embedding = get_embedding(haiku_text)
  examples = find_similar_examples(query_embedding, top_k=top_k)
  messages = _build_messages(haiku_text, examples)
  return _chat_completion(messages)

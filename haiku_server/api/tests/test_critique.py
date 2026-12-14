import json
from unittest.mock import patch

import pytest
from django.utils import timezone

from api.models import CritiqueDailyUsage, CritiqueExample, Haiku
from api import critique

pytestmark = pytest.mark.django_db


class FakeResponse:
  """requests.Responseの、このモジュールが使う範囲(.raise_for_status/.json())
  だけを再現したダミー。実際にネットワークへは一切出ない。"""

  def __init__(self, json_data, status_code=200):
    self._json_data = json_data
    self.status_code = status_code

  def raise_for_status(self):
    if self.status_code >= 400:
      import requests
      raise requests.HTTPError(f'status={self.status_code}')

  def json(self):
    return self._json_data


def _fake_openai_post(embedding, critique_text):
  """requests.postの差し替え用。呼び出されたURLでembeddings/chat completions
  のどちらかを判定し、それぞれ想定される形のレスポンスを返す。"""

  def _post(url, headers=None, json=None, timeout=None):
    if url.endswith('/embeddings'):
      return FakeResponse({'data': [{'embedding': embedding}]})
    if url.endswith('/chat/completions'):
      return FakeResponse({'choices': [{'message': {'content': critique_text}}]})
    raise AssertionError(f'unexpected url: {url}')

  return _post


def _critique_url(haiku):
  return f'/api/haikus/{haiku.id}/critique/'


class TestCritiqueAction:
  def test_requires_authentication(self, api_client, user_factory):
    author = user_factory()
    haiku = Haiku.objects.create(userPost=author, content='古池や蛙飛び込む水の音')

    response = api_client.post(_critique_url(haiku))

    assert response.status_code == 401

  def test_other_users_private_haiku_returns_404(self, auth_client, other_user):
    haiku = Haiku.objects.create(
        userPost=other_user, content='他人の非公開句', is_public=False
    )

    response = auth_client.post(_critique_url(haiku))

    assert response.status_code == 404

  def test_non_owner_cannot_request_critique_on_public_haiku(self, auth_client, other_user):
    # 添削依頼は投稿者本人のみ(閲覧できる公開句であっても、本人以外は403)
    haiku = Haiku.objects.create(
        userPost=other_user, content='他人の公開句', is_public=True
    )

    response = auth_client.post(_critique_url(haiku))

    assert response.status_code == 403

  def test_missing_api_key_returns_502_and_refunds_quota(self, auth_client, user, settings):
    settings.OPENAI_API_KEY = ''
    haiku = Haiku.objects.create(userPost=user, content='句その1')

    response = auth_client.post(_critique_url(haiku))

    assert response.status_code == 502
    assert 'OPENAI_API_KEY' in response.data['detail']
    # 失敗した分は1日の利用回数カウンタを消費したままにしない(reserve→refund)
    assert CritiqueDailyUsage.objects.get(date=timezone.localdate()).count == 0
    # 失敗時はHaiku側にも何も保存されない
    haiku.refresh_from_db()
    assert haiku.ai_critique in (None, '')

  def test_success_persists_critique_and_consumes_quota(self, auth_client, user, settings):
    settings.OPENAI_API_KEY = 'test-key'

    CritiqueExample.objects.create(
        original_text='桜咲く',
        corrected_text='桜満つ',
        explanation='「咲く」より「満つ」の方が満開の様子が伝わる',
        source='teacher',
        embedding=json.dumps([1.0, 0.0, 0.0]),
    )
    haiku = Haiku.objects.create(userPost=user, content='桜が咲いた')

    with patch(
        'api.critique.requests.post',
        side_effect=_fake_openai_post(
            embedding=[0.9, 0.1, 0.0],
            critique_text='添削後の句: 桜満つ\n講評: より満開の様子が伝わります。',
        ),
    ) as mocked_post:
      response = auth_client.post(_critique_url(haiku))

    assert response.status_code == 200
    assert response.data['critique'] == '添削後の句: 桜満つ\n講評: より満開の様子が伝わります。'
    assert mocked_post.call_count == 2  # embeddings用・chat/completions用

    # Haiku側に保存され、1日の利用回数カウンタも1消費されている
    haiku.refresh_from_db()
    assert haiku.ai_critique == '添削後の句: 桜満つ\n講評: より満開の様子が伝わります。'
    assert CritiqueDailyUsage.objects.get(date=timezone.localdate()).count == 1

    chat_call = mocked_post.call_args_list[1]
    user_message = chat_call.kwargs['json']['messages'][1]['content']
    assert '桜咲く' in user_message

  def test_already_critiqued_returns_saved_result_without_calling_llm(
      self, auth_client, user
  ):
    haiku = Haiku.objects.create(
        userPost=user,
        content='一度添削済みの句',
        ai_critique='保存済みの添削結果です。',
    )

    with patch('api.critique.requests.post') as mocked_post:
      response = auth_client.post(_critique_url(haiku))

    assert response.status_code == 200
    assert response.data['critique'] == '保存済みの添削結果です。'
    # 既に添削済みなのでLLM(埋め込み・チャット補完とも)は一切呼ばない
    mocked_post.assert_not_called()
    # 1日の利用回数カウンタも消費されない(そもそも行自体が作られない)
    assert not CritiqueDailyUsage.objects.filter(date=timezone.localdate()).exists()

  def test_rejects_once_daily_limit_is_reached(self, auth_client, user, settings):
    settings.OPENAI_API_KEY = 'test-key'
    limit = settings.CRITIQUE_DAILY_LIMIT
    haikus = [
        Haiku.objects.create(userPost=user, content=f'句その{i}')
        for i in range(limit + 1)
    ]

    with patch(
        'api.critique.requests.post',
        side_effect=_fake_openai_post(embedding=[1.0, 0.0], critique_text='添削結果'),
    ):
      for haiku in haikus[:limit]:
        response = auth_client.post(_critique_url(haiku))
        assert response.status_code == 200

      # 上限に達した次の1回(別の句)は429になる
      response = auth_client.post(_critique_url(haikus[limit]))

    assert response.status_code == 429
    assert str(limit) in response.data['detail']
    assert CritiqueDailyUsage.objects.get(date=timezone.localdate()).count == limit
    # 429になった句自体には何も保存されない
    haikus[limit].refresh_from_db()
    assert haikus[limit].ai_critique in (None, '')


class TestFindSimilarExamples:
  def test_orders_by_cosine_similarity_descending(self):
    close = CritiqueExample.objects.create(
        original_text='近い例', corrected_text='近い例(添削後)', source='teacher',
        embedding=json.dumps([1.0, 0.0]),
    )
    far = CritiqueExample.objects.create(
        original_text='遠い例', corrected_text='遠い例(添削後)', source='teacher',
        embedding=json.dumps([0.0, 1.0]),
    )
    # embedding未計算の行は検索対象から除外されることも合わせて確認する
    CritiqueExample.objects.create(
        original_text='埋め込み無し', corrected_text='埋め込み無し(添削後)', source='teacher',
        embedding=None,
    )

    result = critique.find_similar_examples([0.9, 0.1], top_k=2)

    assert result == [close, far]

from django.core.exceptions import ValidationError
from django.db import models
from django.contrib.auth.models import (
    AbstractBaseUser,
    BaseUserManager,
    PermissionsMixin,
)
from django.conf import settings


def upload_avatar_path(instance, filename):
  ext = filename.split('.')[-1]
  # instance.userProfile.id (数字のみ)と instance.nickName (任意の文字列、
  # 空の場合もある)の間に区切り文字を入れずに連結していたため、例えば
  # userProfile.id=1・nickName='23' のユーザーと、userProfile.id=12・
  # nickName='3' の別ユーザーが、どちらも同じ 'avatars/123.ext' という
  # S3オブジェクトキーを生成してしまい、後からアップロードした方が相手の
  # アバター画像を上書きしてしまう(＝違う人のプロフィール画像が表示される)
  # 不具合があった。idは常に数字のみなので、区切り文字(ここでは'_')を
  # 挟むことで、2つの(id, nickName)の組が異なれば生成される文字列も
  # 必ず異なるようにしている。
  return f'avatars/{instance.userProfile.id}_{instance.nickName}.{ext}'


# アバター画像のアップロード上限
MAX_AVATAR_SIZE_MB = 5
MAX_AVATAR_SIZE_BYTES = MAX_AVATAR_SIZE_MB * 1024 * 1024


def validate_avatar_size(file):
  if file.size > MAX_AVATAR_SIZE_BYTES:
    raise ValidationError(
        f'画像サイズは{MAX_AVATAR_SIZE_MB}MB以下にしてください。'
    )


def upload_post_path(instance, filename):
  ext = filename.split('.')[-1]
  return f'posts/{instance.userPost.id}{instance.content}.{ext}'


class UserManager(BaseUserManager):
  def create_user(self, email, password, username='', **extra_fields):

    if not email:
      raise ValueError('email is must')

    user = self.model(
        email=self.normalize_email(email), username=username, **extra_fields
    )
    user.set_password(password)
    user.save(using=self._db)

    return user

  def create_superuser(self, email, password, username='', **extra_fields):
    extra_fields.setdefault('is_staff', True)
    extra_fields.setdefault('is_superuser', True)

    return self.create_user(email, password, username, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
  email = models.EmailField(max_length=50, unique=True)
  username = models.CharField(max_length=20, blank=True)
  is_active = models.BooleanField(default=True)
  is_staff = models.BooleanField(default=False)

  objects = UserManager()

  USERNAME_FIELD = 'email'

  def __str__(self):
    return self.email


class Profile(models.Model):
  # プロフィール画面では現状avatar画像のみ編集対象にしており、
  # 表示名は（投稿等と同じく）Userモデルのusernameを使うため必須にしない
  nickName = models.CharField(max_length=20, blank=True, default='')
  userProfile = models.OneToOneField(
      settings.AUTH_USER_MODEL, related_name='userProfile', on_delete=models.CASCADE
  )
  created_on = models.DateTimeField(auto_now_add=True)
  img = models.ImageField(
      blank=True,
      null=True,
      upload_to=upload_avatar_path,
      validators=[validate_avatar_size],
  )

  def __str__(self):
    return self.nickName


# 季語の季節。KigoモデルとHaikuモデルの両方で共通して使う
SEASON_CHOICES = (
    ('春', '春'),
    ('夏', '夏'),
    ('秋', '秋'),
    ('冬', '冬'),
    ('新年', '新年'),
)


class Kigo(models.Model):
  # 季語辞書。メンテナンスは管理画面（/admin/）から行う想定
  word = models.CharField(max_length=20, unique=True)
  season = models.CharField(max_length=10, choices=SEASON_CHOICES)

  def __str__(self):
    return self.word


class Haiku(models.Model):
  userPost = models.ForeignKey(
      settings.AUTH_USER_MODEL, related_name='userPost', on_delete=models.CASCADE
  )
  # 改行(最大2個：五・七・五の区切り)を含めずに50文字まで許可するため、
  # 実際のカラム長は余裕を持たせて52にしている
  content = models.CharField(max_length=52)
  good = models.ManyToManyField(settings.AUTH_USER_MODEL, through='Good')
  created_at = models.DateTimeField(auto_now_add=True)
  # 投稿時にサーバー側で自動判定した季語・季節（無ければNULL）。
  # ユーザが後から編集することもできる
  kigo = models.CharField(max_length=20, blank=True, null=True)
  season = models.CharField(
      max_length=10, choices=SEASON_CHOICES, blank=True, null=True
  )
  # 公開範囲。Falseの場合は投稿者本人以外には一覧・検索・詳細のいずれにも表示しない
  is_public = models.BooleanField(default=True)
  # AIによる添削結果。一度生成したら保存しておき、次回以降は再生成せず
  # 保存済みの結果をそのまま返す(OpenAI APIの呼び出しコスト削減のため)。
  # 未添削の場合はNULL。
  ai_critique = models.TextField(blank=True, null=True)


class Comment(models.Model):
  text = models.CharField(max_length=100)
  userComment = models.ForeignKey(
      settings.AUTH_USER_MODEL, related_name='userComment', on_delete=models.CASCADE
  )
  post = models.ForeignKey(Haiku, on_delete=models.CASCADE)

  def __str__(self):
    return self.text


class Good(models.Model):
  user = models.ForeignKey(
      settings.AUTH_USER_MODEL,
      on_delete=models.CASCADE,
      related_name='user_relationships',
  )
  haiku = models.ForeignKey(
      Haiku, on_delete=models.CASCADE, related_name='haiku_relationships'
  )

  class Meta:
    constraints = [
        models.UniqueConstraint(fields=['user', 'haiku'], name='unique_set')
    ]


class Follow(models.Model):
  # フォローしている側
  follower = models.ForeignKey(
      settings.AUTH_USER_MODEL,
      on_delete=models.CASCADE,
      related_name='following_relationships',
  )
  # フォローされている側
  following = models.ForeignKey(
      settings.AUTH_USER_MODEL,
      on_delete=models.CASCADE,
      related_name='follower_relationships',
  )
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    constraints = [
        models.UniqueConstraint(
            fields=['follower', 'following'], name='unique_follow'
        )
    ]


# 添削のお手本としてLLMに提示する「原句 → 添削」のペア。
# source='teacher'が実際に俳句の先生に添削してもらった本物のサンプル、
# source='ai_generated'はそれを元にAI(ChatGPT等)に生成してもらった類似の
# サンプルで、どちらも管理画面(/admin/)から手入力する想定
# (Kigoモデルと同じく、メンテナンスはadminから行う)。
CRITIQUE_SOURCE_CHOICES = (
    ('teacher', '俳句の先生による添削(実例)'),
    ('ai_generated', 'AIが生成した類似例'),
)


class CritiqueExample(models.Model):
  original_text = models.CharField(max_length=52)
  corrected_text = models.CharField(max_length=52)
  # 添削の理由・ポイントの説明。必須ではないが、あるとLLMが
  # 「なぜそう直すか」まで含めて添削の方針を真似しやすくなる
  explanation = models.TextField(blank=True, default='')
  source = models.CharField(max_length=20, choices=CRITIQUE_SOURCE_CHOICES)
  # original_textをベクトル化したもの。JSON配列をdumpsした文字列として
  # 保存する(JSONFieldではなくTextFieldにしているのは、Django標準の
  # JSONFieldが使うMySQLのネイティブJSON型に依存せず、将来DBを変えても
  # 困らないようにするため)。admin保存時にsave()内で自動計算を試みるが、
  # OPENAI_API_KEY未設定・API呼び出し失敗時はNoneのまま保存され、
  # 類似例検索の対象から除外されるだけで保存自体は失敗しない。
  embedding = models.TextField(blank=True, null=True)
  created_at = models.DateTimeField(auto_now_add=True)

  def __str__(self):
    return self.original_text

  def save(self, *args, **kwargs):
    if not self.embedding and self.original_text:
      # 循環import(critique.py側がmodels.pyのCritiqueExampleを参照する)を
      # 避けるため、ここでは関数内でimportする
      from . import critique
      import json
      try:
        self.embedding = json.dumps(critique.get_embedding(self.original_text))
      except critique.CritiqueError as err:
        # 添削データ自体の保存を失敗させたくないので、埋め込み計算の失敗は
        # ログに残すだけにする。OPENAI_API_KEY未設定時のローカル開発や、
        # 外部APIが一時的に不通の場合でもadmin保存はできるようにするため。
        # (未計算分は後でrecompute_critique_embeddingsコマンドで一括計算できる)
        print(f'[CritiqueExample.save] embedding計算に失敗: {err}')
    super().save(*args, **kwargs)


class CritiqueDailyUsage(models.Model):
  # 添削依頼(/api/critique/)の、全ユーザー合計の1日あたりの利用回数を
  # 記録するカウンタ。OpenAI APIの呼び出し課金が発生する機能のため、
  # 1日の合計回数に上限を設けてコストを抑える(上限自体は
  # settings.CRITIQUE_DAILY_LIMIT、既定3回。views.CritiqueViewから
  # 日付ごとに1行だけ作ってcountを増減する)。
  date = models.DateField(unique=True)
  count = models.PositiveIntegerField(default=0)

  def __str__(self):
    return f'{self.date}: {self.count}回'

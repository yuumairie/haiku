from django.conf import settings
from django.db import transaction
from django.db.models import F, Q
from django.shortcuts import render
from django.utils import timezone
from rest_framework.permissions import (
    IsAuthenticated,
    AllowAny,
    IsAuthenticatedOrReadOnly,
)
from rest_framework import generics
from rest_framework.decorators import action
from .models import Haiku, Profile, Comment, User, Good, Follow, Kigo, CritiqueDailyUsage
from rest_framework import viewsets
from . import serializers
from .ownpermissions import (
    ProfilePermission,
    HaikuPermission,
    CommentPermission,
    FollowPermission,
)
from rest_framework.response import Response
from rest_framework import status
from . import critique as critique_service


class CreateUserView(generics.CreateAPIView):
  serializer_class = serializers.UserSerializer
  permission_classes = (AllowAny,)


class ProfileViewSet(viewsets.ModelViewSet):
  # IsAuthenticatedOrReadOnly: 読み取りは誰でも、書き込みはログインユーザーのみ
  # ProfilePermission: 更新・削除はさらに本人のみに限定する
  permission_classes = (IsAuthenticatedOrReadOnly, ProfilePermission)
  queryset = Profile.objects.all()
  serializer_class = serializers.ProfileSerializer

  def get_queryset(self):
    queryset = Profile.objects.all()

    # フロント(main.tsのaxiosインターセプタ)がリクエストパラメータを
    # 自動的にsnake_caseへ変換して送っている(他のViewSetのuser_post・
    # follower・following等と同様)ため、ここもuser_profileで受け取る
    # 必要がある。ここをuserProfile(camelCase)のままにしていたため、
    # 実際に送られてくるuser_profileと一致せず絞り込みが一切効かず、
    # 常に全ユーザのプロフィール一覧がそのまま返っていた(=プロフィール
    # 画面で、絞り込まれず先頭に来た別人のプロフィール画像が表示されて
    # いた)。
    user_id = self.request.query_params.get('user_profile')
    if user_id:
      queryset = queryset.filter(userProfile_id=user_id)

    return queryset

  def perform_create(self, selializer):
    selializer.save(userProfile=self.request.user)


class MyProfileListView(generics.ListAPIView):
  queryset = User.objects.all()
  serializer_class = serializers.UserSerializer

  def get_queryset(self):
    return self.queryset.filter(email=self.request.user)


class MyProfileUpdateView(generics.RetrieveUpdateAPIView):
  # プロフィール画面：ログイン中のユーザ自身の表示名（username）の確認・編集用。
  # 対象は常にログイン中の自分自身なので、URLにidは含めない。
  permission_classes = (IsAuthenticated,)
  serializer_class = serializers.MyUsernameSerializer

  def get_object(self):
    return self.request.user


class GoodViewSet(viewsets.ModelViewSet):
  queryset = Good.objects.all()
  serializer_class = serializers.GoodSerializer
  permission_classes = (IsAuthenticatedOrReadOnly,)

  def get_queryset(self):
    # 非公開の句についた「ゆかし」は、その句自体が見えない人には見せない
    user = self.request.user
    if user.is_authenticated:
      return Good.objects.filter(Q(haiku__is_public=True) | Q(haiku__userPost=user))
    return Good.objects.filter(haiku__is_public=True)


def _detect_kigo(content):
  # contentに含まれる季語のうち、最長一致のものを採用する
  # （「桜」と「桜前線」のように短い季語が長い季語に含まれる場合に、
  # より具体的な方を優先するため）。
  # 該当する季語が無ければ (None, None) を返す。
  matched = None
  for kigo in Kigo.objects.all():
    if kigo.word in content and (
        matched is None or len(kigo.word) > len(matched.word)
    ):
      matched = kigo
  if matched:
    return matched.word, matched.season
  return None, None


class HaikuViewSet(viewsets.ModelViewSet):
  # IsAuthenticatedOrReadOnly: 読み取りは誰でも、書き込みはログインユーザーのみ
  # HaikuPermission: 更新・削除はさらに投稿者本人のみに限定する
  permission_classes = (IsAuthenticatedOrReadOnly, HaikuPermission)
  queryset = Haiku.objects.all()

  # 一覧取得時、userPostで絞り込まない場合に返す最大件数
  DEFAULT_LIMIT = 100

  def get_queryset(self):
    # 非公開(is_public=False)の句は投稿者本人にしか見せない。
    # (一覧・検索・詳細・更新・削除の全てがこのget_querysetを経由するため、
    #  ここで絞り込むだけで他人の非公開句にはどの経路からも到達できなくなる)
    user = self.request.user
    if user.is_authenticated:
      queryset = Haiku.objects.filter(Q(is_public=True) | Q(userPost=user))
    else:
      queryset = Haiku.objects.filter(is_public=True)
    queryset = queryset.order_by('-created_at')

    # ?userPost=<ユーザID> で投稿者を絞り込めるようにする
    user_id = self.request.query_params.get('user_post')
    if user_id:
      queryset = queryset.filter(userPost_id=user_id)

    # ?content=<キーワード> で句の内容をキーワード検索できるようにする
    keyword = self.request.query_params.get('content')
    if keyword:
      queryset = queryset.filter(content__icontains=keyword)

    # ?season=<季節> で季節を絞り込めるようにする
    season = self.request.query_params.get('season')
    if season:
      queryset = queryset.filter(season=season)

    # 絞り込み条件が無い一覧取得（list）の場合は最大100件に制限する。
    # 1件取得（retrieve）・更新・削除・絞り込み検索時はここで制限せず、全件から探せるようにする。
    if not user_id and not keyword and not season and self.action == 'list':
      return queryset[: self.DEFAULT_LIMIT]

    return queryset

  def get_serializer_class(self):
    if self.request.method == 'GET':
      return serializers.HaikuReadSerializer
    return serializers.HaikuWriteSerializer

  def perform_create(self, serializer):
    # 季語はクライアントの入力に関わらず、投稿内容からサーバー側で自動判定する
    kigo, season = _detect_kigo(serializer.validated_data.get('content', ''))
    serializer.save(userPost=self.request.user, kigo=kigo, season=season)

  @action(detail=True, methods=['post'])
  def critique(self, request, pk=None):
    # permission_classesをここで上書きしていないため、クラス全体の
    # (IsAuthenticatedOrReadOnly, HaikuPermission)がそのまま適用される。
    # POSTは安全メソッドではないので、HaikuPermission.has_object_permission
    # により投稿者本人以外は403になる(添削依頼は自分の句のみ)。
    # また、get_object()はget_queryset()(非公開句のアクセス制御)を経由する
    # ため、他人の非公開句を指定された場合は通常のretrieve等と同様に404になる。
    haiku = self.get_object()

    # 既に添削済みなら、LLMを呼び出さず保存済みの結果をそのまま返す
    # (同じ句に何度もOpenAI APIの課金を発生させないため)。
    if haiku.ai_critique:
      return Response({'critique': haiku.ai_critique})

    # コスト管理のため、全ユーザー合計で1日settings.CRITIQUE_DAILY_LIMIT回まで
    # に制限する(ユーザー単位ではなく全体の合計である点に注意)。
    # 「空きがあるか確認してから予約する」をUPDATE 1文(count__lt=上限の
    # 条件付きUPDATE)でまとめて行うことで、ほぼ同時に複数リクエストが
    # 来ても合計が上限を超えないようにしている
    # (select_for_updateを使わないのは、SQLite(テスト環境)でサポートが
    #  不安定なため。条件付きUPDATEはどのDBでも同じように動く)。
    today = timezone.localdate()
    with transaction.atomic():
      CritiqueDailyUsage.objects.get_or_create(date=today)
      reserved = CritiqueDailyUsage.objects.filter(
          date=today, count__lt=settings.CRITIQUE_DAILY_LIMIT
      ).update(count=F('count') + 1)

    if not reserved:
      return Response(
          {
              'detail': (
                  f'本日の添削利用回数の上限(全ユーザー合計'
                  f'{settings.CRITIQUE_DAILY_LIMIT}回)に達しました。'
                  '日付が変わってから再度お試しください。'
              )
          },
          status=status.HTTP_429_TOO_MANY_REQUESTS,
      )

    try:
      critique_text = critique_service.generate_critique(haiku.content)
    except critique_service.CritiqueError as err:
      # 失敗した分まで1日の枠を消費させないよう、予約した分を1つ戻す
      CritiqueDailyUsage.objects.filter(date=today, count__gt=0).update(
          count=F('count') - 1
      )
      # OPENAI_API_KEY未設定・外部APIのネットワークエラー・レスポンス形式
      # 異常などをまとめてここで502として返す。フロント(main.tsの共通
      # インターセプタ)側はstatus>=500を「サーバーエラー」として共通の
      # トーストを出す分類にしているため、画面個別のハンドリングは不要。
      return Response({'detail': str(err)}, status=status.HTTP_502_BAD_GATEWAY)

    haiku.ai_critique = critique_text
    haiku.save(update_fields=['ai_critique'])

    return Response({'critique': critique_text})


class UserSearchView(generics.ListAPIView):
  # ユーザ名での検索。誰でも検索できるようにする。
  permission_classes = (AllowAny,)
  serializer_class = serializers.UserSerializer

  # キーワード無しの場合に返す最大件数
  DEFAULT_LIMIT = 100

  def get_queryset(self):
    queryset = User.objects.all().order_by('username')

    # ?username=<キーワード> でユーザ名を部分一致検索できるようにする
    keyword = self.request.query_params.get('username')
    if keyword:
      return queryset.filter(username__icontains=keyword)

    return queryset[: self.DEFAULT_LIMIT]


class CommentViewSet(viewsets.ModelViewSet):
  # IsAuthenticatedOrReadOnly: 読み取りは誰でも、書き込みはログインユーザーのみ
  # CommentPermission: 更新・削除はさらにコメント投稿者本人のみに限定する
  permission_classes = (IsAuthenticatedOrReadOnly, CommentPermission)
  queryset = Comment.objects.all()

  def get_queryset(self):
    # 非公開の句についたコメントは、その句自体が見えない人には見せない
    user = self.request.user
    if user.is_authenticated:
      queryset = Comment.objects.filter(
          Q(post__is_public=True) | Q(post__userPost=user)
      )
    else:
      queryset = Comment.objects.filter(post__is_public=True)
    queryset = queryset.order_by('id')

    # ?post=<俳句ID> でその句へのコメントだけに絞り込めるようにする
    post_id = self.request.query_params.get('post')
    if post_id:
      return queryset.filter(post_id=post_id)

    return queryset

  def get_serializer_class(self):
    if self.request.method == 'GET':
      return serializers.CommentReadSerializer
    return serializers.CommentSerializer

  def perform_create(self, serializer):
    serializer.save(userComment=self.request.user)


class FollowViewSet(viewsets.ModelViewSet):
  # IsAuthenticatedOrReadOnly: 読み取りは誰でも、書き込みはログインユーザーのみ
  # FollowPermission: 削除はさらにフォローした本人のみに限定する
  permission_classes = (IsAuthenticatedOrReadOnly, FollowPermission)
  queryset = Follow.objects.all()

  def get_queryset(self):
    queryset = Follow.objects.all().order_by('-created_at')

    # ?follower=<ユーザID> でそのユーザがフォローしている相手一覧に絞り込む
    follower_id = self.request.query_params.get('follower')
    if follower_id:
      queryset = queryset.filter(follower_id=follower_id)

    # ?following=<ユーザID> でそのユーザをフォローしているユーザ一覧に絞り込む
    following_id = self.request.query_params.get('following')
    if following_id:
      queryset = queryset.filter(following_id=following_id)

    return queryset

  def get_serializer_class(self):
    if self.request.method == 'GET':
      return serializers.FollowReadSerializer
    return serializers.FollowSerializer

  def perform_create(self, serializer):
    serializer.save(follower=self.request.user)

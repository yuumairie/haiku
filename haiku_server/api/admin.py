from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.translation import gettext as _
from . import models


class UserAdmin(BaseUserAdmin):
  ordering = ['id']
  list_display = ['email', 'username']
  fieldsets = (
      (None, {'fields': ('email', 'password')}),
      (_('personal Info'), {'fields': ('username',)}),
      (
          _('permissions'),
          {
              'fields': (
                  'is_active',
                  'is_staff',
                  'is_superuser',
              )
          },
      ),
      (_('Important dates'), {'fields': ('last_login',)}),
  )
  add_fieldsets = (
      (None, {'classes': ('wide',), 'fields': (
          'email', 'password', 'password2', 'username')}),
  )


admin.site.register(models.User, UserAdmin)
admin.site.register(models.Haiku)
admin.site.register(models.Kigo)


@admin.register(models.CritiqueExample)
class CritiqueExampleAdmin(admin.ModelAdmin):
  # 俳句の先生による添削例・AIが生成した類似例を手入力するための管理画面。
  # has_embeddingで「検索(参考例として使われる対象)に乗っているか」が
  # 一覧からひと目で分かるようにしている(embedding計算はモデルのsave()で
  # 自動的に試みるが、APIキー未設定時などは空のままになり得るため)。
  list_display = ('original_text', 'corrected_text', 'source', 'has_embedding')
  list_filter = ('source',)
  search_fields = ('original_text', 'corrected_text')

  def has_embedding(self, obj):
    return bool(obj.embedding)
  has_embedding.boolean = True
  has_embedding.short_description = '埋め込み計算済み'


@admin.register(models.CritiqueDailyUsage)
class CritiqueDailyUsageAdmin(admin.ModelAdmin):
  # 1日あたりの添削利用回数の確認用。countを手動で編集すれば、その日の
  # 残り枠を(上限3回の範囲内で)調整することもできる。
  list_display = ('date', 'count')
  ordering = ('-date',)

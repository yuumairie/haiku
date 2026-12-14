# Haikuに、AIによる添削結果を保存するai_critiqueフィールドを追加する。
# 一度添削した結果を保存しておくことで、同じ句に対して何度も
# OpenAI APIを呼び出さずに済むようにする。

from django.db import migrations, models


class Migration(migrations.Migration):

  dependencies = [
    ('api', '0015_critiquedailyusage'),
  ]

  operations = [
    migrations.AddField(
      model_name='haiku',
      name='ai_critique',
      field=models.TextField(blank=True, null=True),
    ),
  ]

# AIによる俳句添削機能用のお手本データ(CritiqueExample)を追加する。

from django.db import migrations, models


class Migration(migrations.Migration):

  dependencies = [
    ('api', '0013_haiku_is_public'),
  ]

  operations = [
    migrations.CreateModel(
      name='CritiqueExample',
      fields=[
        (
          'id',
          models.AutoField(
            auto_created=True,
            primary_key=True,
            serialize=False,
            verbose_name='ID',
          ),
        ),
        ('original_text', models.CharField(max_length=52)),
        ('corrected_text', models.CharField(max_length=52)),
        ('explanation', models.TextField(blank=True, default='')),
        (
          'source',
          models.CharField(
            choices=[
              ('teacher', '俳句の先生による添削(実例)'),
              ('ai_generated', 'AIが生成した類似例'),
            ],
            max_length=20,
          ),
        ),
        ('embedding', models.TextField(blank=True, null=True)),
        ('created_at', models.DateTimeField(auto_now_add=True)),
      ],
    ),
  ]

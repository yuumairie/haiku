# 添削機能(/api/critique/)の1日あたり利用回数カウンタ(CritiqueDailyUsage)を追加する。

from django.db import migrations, models


class Migration(migrations.Migration):

  dependencies = [
    ('api', '0014_critiqueexample'),
  ]

  operations = [
    migrations.CreateModel(
      name='CritiqueDailyUsage',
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
        ('date', models.DateField(unique=True)),
        ('count', models.PositiveIntegerField(default=0)),
      ],
    ),
  ]

# Trivia -> Haiku のモデル名変更がmodels.py側だけ行われていて、
# マイグレーション側には一度も反映されていなかった。
# （これが「Table 'haiku.api_haiku' doesn't exist」の原因）
#
# 当初はこのマイグレーションの時点での「実際のDBの状態」を決め打ちして
# SeparateDatabaseAndStateでSQLの要不要を振り分けていたが、ローカル開発DBと
# 本番RDSとで過去の手動操作の進み具合が逆だった(片方はテーブル名リネーム
# 済み・FK列名が未対応、もう片方はその逆)ため、どちらか一方の前提で
# 書くと必ずもう一方で失敗する状態になっていた。
#
# そのため、DB操作部分は「今の実際のテーブル/カラムの有無をその場で見て、
# 必要な分だけSQLを発行する」形(RunPython)にし、環境差を吸収できるように
# している。Djangoの管理状態(state_operations)側は、最終的にあるべき形
# （Haikuモデル・genre/explanation無し・Good.haiku・Genre削除済み）に
# 揃えるだけなので、これまで通り決め打ちでよい。

from django.db import migrations, models
import django.db.models.deletion


def fixup_schema(apps, schema_editor):
  connection = schema_editor.connection

  with connection.cursor() as cursor:
    existing_tables = set(connection.introspection.table_names(cursor))

    # 1. api_trivia -> api_haiku のテーブルリネーム(未対応なら実施)
    if 'api_trivia' in existing_tables and 'api_haiku' not in existing_tables:
      cursor.execute('RENAME TABLE api_trivia TO api_haiku')
    existing_tables = set(connection.introspection.table_names(cursor))

    # 2. genre / explanation カラムの削除(存在するなら削除)
    if 'api_haiku' in existing_tables:
      haiku_columns = {
          col.name
          for col in connection.introspection.get_table_description(cursor, 'api_haiku')
      }
      if 'genre' in haiku_columns:
        cursor.execute('ALTER TABLE api_haiku DROP COLUMN genre')
      if 'explanation' in haiku_columns:
        cursor.execute('ALTER TABLE api_haiku DROP COLUMN explanation')

    # 3. api_good.trivia_id -> haiku_id のカラムリネーム(未対応なら実施)
    if 'api_good' in existing_tables:
      good_columns = {
          col.name
          for col in connection.introspection.get_table_description(cursor, 'api_good')
      }
      if 'trivia_id' in good_columns and 'haiku_id' not in good_columns:
        cursor.execute('ALTER TABLE api_good RENAME COLUMN trivia_id TO haiku_id')

    # 4. api_genre テーブルの削除(存在するなら削除)
    if 'api_genre' in existing_tables:
      cursor.execute('DROP TABLE api_genre')


class Migration(migrations.Migration):

  dependencies = [
    ('api', '0007_auto_20261003_1615'),
  ]

  operations = [
    migrations.SeparateDatabaseAndState(
      state_operations=[
        migrations.RenameModel(
          old_name='Trivia',
          new_name='Haiku',
        ),
        migrations.RemoveField(
          model_name='haiku',
          name='genre',
        ),
        migrations.RemoveField(
          model_name='haiku',
          name='explanation',
        ),
        migrations.RenameField(
          model_name='good',
          old_name='trivia',
          new_name='haiku',
        ),
        migrations.AlterField(
          model_name='good',
          name='haiku',
          field=models.ForeignKey(
            on_delete=django.db.models.deletion.CASCADE,
            related_name='haiku_relationships',
            to='api.haiku',
          ),
        ),
        migrations.RemoveConstraint(
          model_name='good',
          name='unique_set',
        ),
        migrations.AddConstraint(
          model_name='good',
          constraint=models.UniqueConstraint(
            fields=('user', 'haiku'), name='unique_set'
          ),
        ),
        migrations.DeleteModel(
          name='Genre',
        ),
      ],
      database_operations=[
        migrations.RunPython(fixup_schema, migrations.RunPython.noop),
      ],
    ),
  ]

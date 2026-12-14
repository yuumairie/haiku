# CritiqueExample(AI添削のお手本データ)のembeddingを一括(再)計算する。
#
# 使いどころ:
#  - 初めてOPENAI_API_KEYを設定した直後(それまでにadminで登録した分は
#    埋め込み未計算のまま保存されている)
#  - admin保存時にAPI呼び出しが一時的に失敗し、embeddingが空のまま残って
#    しまった行がある場合
#  - original_textを後から手直しして、embeddingを計算し直したい場合
#    (--forceを付けると、既に計算済みの行も含めて全件再計算する)

import json

from django.core.management.base import BaseCommand

from api import critique
from api.models import CritiqueExample


class Command(BaseCommand):
  help = (
      'CritiqueExampleのembeddingを(未計算のものだけ、または--forceで全件)'
      '一括計算し直す。'
  )

  def add_arguments(self, parser):
    parser.add_argument(
        '--force',
        action='store_true',
        help='embedding計算済みの行も含めて全件計算し直す',
    )

  def handle(self, *args, **options):
    targets = CritiqueExample.objects.all()
    if not options['force']:
      targets = targets.filter(embedding__isnull=True) | targets.filter(embedding='')

    total = targets.count()
    updated = 0
    for example in targets:
      try:
        embedding = critique.get_embedding(example.original_text)
      except critique.CritiqueError as err:
        self.stderr.write(f'[スキップ] id={example.id} "{example.original_text}": {err}')
        continue
      example.embedding = json.dumps(embedding)
      example.save(update_fields=['embedding'])
      updated += 1

    self.stdout.write(self.style.SUCCESS(f'{updated}/{total}件のembeddingを更新しました。'))

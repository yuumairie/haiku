import os
import boto3
from PIL import Image
from io import BytesIO

s3 = boto3.client('s3')

MAX_SIZE = int(os.environ.get('MAX_SIZE', '256'))
THUMBNAIL_PREFIX = os.environ.get('THUMBNAIL_PREFIX', 'thumbnails/')


def handler(event, context):
  for record in event['Records']:
    bucket = record['s3']['bucket']['name']
    key = record['s3']['object']['key']

    response = s3.get_object(Bucket=bucket, Key=key)
    image = Image.open(BytesIO(response['Body'].read()))
    image.thumbnail((MAX_SIZE, MAX_SIZE))

    buffer = BytesIO()
    image_format = image.format or 'JPEG'
    image.save(buffer, format=image_format)
    buffer.seek(0)

    filename = os.path.basename(key)
    thumbnail_key = f'{THUMBNAIL_PREFIX}{filename}'

    s3.put_object(
        Bucket=bucket,
        Key=thumbnail_key,
        Body=buffer,
        ContentType=response.get('ContentType', 'image/jpeg'),
    )

  return {'statusCode': 200}

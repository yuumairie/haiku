FROM public.ecr.aws/lambda/python:3.12

RUN pip install Pillow

COPY handler.py ${LAMBDA_TASK_ROOT}

CMD ["handler.handler"] 
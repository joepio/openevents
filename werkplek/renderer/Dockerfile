FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends tzdata fonts-dejavu-extra && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY renderer.py uitnodiging.txt ./
USER 65534:65534
CMD ["python", "-B", "renderer.py", "0.0.0.0"]

#!/bin/bash
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
cd "$SCRIPT_DIR"

if pgrep -f "uvicorn app:app --host 127.0.0.1 --port 8000" > /dev/null; then
  echo "Сервис ГВЭ уже запущен."
  echo "Можно закрыть это окно и работать в Меркурии."
  sleep 3
  exit 0
fi

source .venv/bin/activate

nohup uvicorn app:app --host 127.0.0.1 --port 8000 > service.log 2>&1 &
disown

sleep 2

if pgrep -f "uvicorn app:app --host 127.0.0.1 --port 8000" > /dev/null; then
  echo "Сервис ГВЭ запущен."
  echo "Это окно можно закрыть — сервис продолжит работать."
  echo "Лог ошибок: $SCRIPT_DIR/service.log"
else
  echo "Не удалось запустить сервис. Открой файл service.log и пришли его содержимое."
fi

sleep 3

#!/bin/sh
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Installér Node.js 22 eller nyere fra https://nodejs.org og prøv igen."
  read answer
  exit 1
fi
npm start

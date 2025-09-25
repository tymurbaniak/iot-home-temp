#!/bin/bash
set -e

echo "=== Aktualizacja systemu ==="
sudo apt update && sudo apt upgrade -y

echo "=== Instalacja Node.js i NPM (LTS) ==="
# Instalacja NodeSource (wspiera ARM)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs build-essential

echo "=== Instalacja SQLite ==="
sudo apt install -y sqlite3 libsqlite3-dev

echo "=== Pobranie projektu ==="
# jeśli repo jest np. na GitHubie
# git clone https://github.com/twoje/repo.git iot-measurements
# cd iot-measurements

# jeśli pliki już są na Raspberry, zakładamy że jesteś w katalogu projektu
pwd

echo "=== Instalacja zależności Node.js ==="
npm install

echo "=== Uruchomienie aplikacji (dev) ==="
npm start

# Możesz też zainstalować PM2, żeby aplikacja startowała w tle po reboot
# sudo npm install -g pm2
# pm2 start server.js --name iot-measurements
# pm2 save
# pm2 startup systemd

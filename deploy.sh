#!/usr/bin/env bash
# 会计知识答题 — 部署 / 启动 / 更新
# 用法: ./deploy.sh [install|start|stop|restart|update|status|logs]
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# reuse the service already installed for this directory
if [ -z "${SERVICE:-}" ]; then
  for f in /etc/systemd/system/*.service; do
    if grep -qx "WorkingDirectory=$APP_DIR" "$f" 2>/dev/null; then
      SERVICE="$(basename "$f" .service)"; break
    fi
  done
fi
SERVICE="${SERVICE:-accounting-quiz}"
UNIT="/etc/systemd/system/$SERVICE.service"
# keep the port used at install time when PORT is not passed again
if [ -z "${PORT:-}" ] && [ -f "$UNIT" ]; then
  PORT="$(awk '/--port/{print $NF}' "$UNIT" | head -1)"
fi
PORT="${PORT:-8910}"
PY="$APP_DIR/.venv/bin/python"

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m错误:\033[0m %s\n' "$*" >&2; exit 1; }

need_root() { [ "$(id -u)" -eq 0 ] || die "请用 root 运行：sudo ./deploy.sh $*"; }

check_systemd() { command -v systemctl >/dev/null || die "本脚本依赖 systemd"; }

install_deps() {
  command -v python3 >/dev/null || die "未安装 python3"
  [ -x "$PY" ] || { say "创建虚拟环境"; python3 -m venv "$APP_DIR/.venv"; }
  say "安装依赖"
  "$APP_DIR/.venv/bin/pip" install -q --upgrade pip
  "$APP_DIR/.venv/bin/pip" install -q -r "$APP_DIR/requirements.txt"
  mkdir -p "$APP_DIR/data"
}

write_unit() {
  cat >"$UNIT" <<EOF
[Unit]
Description=Accounting quiz (single user, server-side progress)
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=$APP_DIR
ExecStart=$PY -m uvicorn app:app --host 0.0.0.0 --port $PORT
Restart=always
RestartSec=3
Environment=PYTHONUNBUFFERED=1

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
}

wait_ready() {
  for _ in $(seq 1 40); do
    systemctl is-active --quiet "$SERVICE" && curl -fsS "http://127.0.0.1:$PORT/api/state" >/dev/null 2>&1 && {
      say "运行中: http://$(hostname -I | awk '{print $1}'):$PORT"
      return 0
    }
    sleep 0.5
  done
  journalctl -u "$SERVICE" -n 30 --no-pager || true
  die "启动失败"
}

case "${1:-install}" in
  install)
    need_root install; check_systemd
    install_deps; write_unit
    systemctl enable "$SERVICE"
    systemctl restart "$SERVICE"
    wait_ready
    ;;
  start)
    need_root start; check_systemd
    systemctl start "$SERVICE"
    wait_ready
    ;;
  stop)
    need_root stop; check_systemd
    systemctl stop "$SERVICE"
    say "已停止"
    ;;
  restart)
    need_root restart; check_systemd
    systemctl restart "$SERVICE"
    wait_ready
    ;;
  update)
    need_root update; check_systemd
    [ -d "$APP_DIR/.git" ] || die "$APP_DIR 不是 git 仓库"
    say "拉取最新代码"
    [ -f "$APP_DIR/data/state.db" ] && cp "$APP_DIR/data/state.db" "$APP_DIR/data/state.db.bak"
    git -C "$APP_DIR" pull --ff-only
    install_deps
    systemctl restart "$SERVICE"
    wait_ready
    ;;
  status)
    check_systemd
    systemctl status "$SERVICE" --no-pager || true
    curl -fsS "http://127.0.0.1:$PORT/api/state" >/dev/null 2>&1 \
      && say "健康检查通过" || die "服务无响应"
    ;;
  logs)
    check_systemd
    journalctl -u "$SERVICE" -n 100 -f
    ;;
  *)
    echo "用法: $0 [install|start|stop|restart|update|status|logs]"
    exit 1
    ;;
esac

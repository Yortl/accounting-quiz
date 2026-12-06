# 会计知识答题

单用户在线答题 Web 应用，1000 题（政治理论 / 法律法规 / 企业会计准则 / 政府会计准则 / 管理会计 / 内部控制）。
答题进度保存在服务器 SQLite，换设备打开同一地址即可继续。答题后（或查看答案时）展示逐题解析，解析可收起；支持自动判分 / 手动判分切换，判定时有可关闭的提示音。

## 部署

需要 Linux + systemd + Python 3.10+，以 root 运行：

```bash
git clone https://github.com/Yortl/accounting-quiz.git
cd accounting-quiz
sudo ./deploy.sh install
```

默认端口 `8910`，安装后访问 `http://<服务器IP>:8910`。换端口：

```bash
sudo PORT=9000 ./deploy.sh install
```

## 更新

```bash
cd accounting-quiz
sudo ./deploy.sh update     # git pull + 依赖 + 重启，不影响答题数据
```

## 其它命令

```bash
sudo ./deploy.sh start|stop|restart|status
sudo ./deploy.sh logs       # 实时日志
```

## 数据

- 答题数据：`data/state.db`（已 gitignore，更新不会覆盖）
- 题库：`data/questions.json`（从 docx 结构化生成，答案随题给出）
- 自检：`python3 test_data.py`（题量、选项、答案合法性、计算题抽查）

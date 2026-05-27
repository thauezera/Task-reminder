# GHL Task Reminder Worker

Serviço Node.js para rodar em VPS e enviar lembrete **1 hora antes do vencimento da Task**.

## Como funciona

1. O worker recebe webhook de task criada (`TaskCreate`) em `POST /webhooks/ghl/tasks`.
2. Salva a task em SQLite com agendamento de `dueDate - 1h`.
3. Um scheduler roda continuamente e, quando chega a hora, envia notificação pelo modo configurado (`ghl_api`, `wazzap_api` ou `workflow_webhook`).
4. O comentário interno menciona o dono do contato (quando o `userId` é resolvido), gerando notificação interna para ele.
5. Se chegar novo webhook com mesmo `taskId` e `dueDate` alterada, o lembrete é reagendado automaticamente.

## Pré-requisitos

- Node.js 20+
- Conta/subconta GHL
- Token de API da subconta com escopo `conversations/message.write` (e leitura de users)

## Instalação

```bash
cp .env.example .env
npm install
npm start
```

Healthcheck:

```bash
curl http://localhost:8080/health
```

## Variáveis de ambiente

Edite `.env`:

```env
PORT=8080
LOG_LEVEL=info
TIMEZONE=America/Sao_Paulo
DB_PATH=./data/reminders.db
FETCH_TIMEOUT_MS=15000
SCAN_INTERVAL_SECONDS=30
MAX_RETRY_ATTEMPTS=8
RETRY_BASE_SECONDS=30

WEBHOOK_SHARED_SECRET=
WEBHOOK_BEARER_TOKEN=
ALLOW_UNAUTHENTICATED_WEBHOOK=false
WEBHOOK_RATE_LIMIT_PER_MINUTE=60
WEBHOOK_EVENTS_TTL_DAYS=7
WEBHOOK_EVENTS_PURGE_INTERVAL_MS=3600000

NOTIFICATION_MODE=ghl_api
GHL_API_BASE_URL=https://services.leadconnectorhq.com
GHL_API_VERSION=2023-02-21
GHL_API_TOKEN=
NOTIFICATION_MESSAGE_TEMPLATE=Lembrete interno para o vendedor: faltam 1 hora para a task.\nTítulo: {taskTitle}\nDescrição: {taskBody}\nVencimento: {dueAtLocal}\nContato: {contactId}\nResponsável: {ownerName} ({ownerEmail})

WAZZAP_API_URL=https://api21.wazzap.ai/api/wazzap/send-message
WAZZAP_API_KEY=
WAZZAP_DISABLE_AI_RESPONSE=true

NOTIFICATION_WEBHOOK_URL=
NOTIFICATION_WEBHOOK_BEARER_TOKEN=
SUBACCOUNT_LOCATION_ID=
LOG_WEBHOOK_PAYLOAD=false
```

## Configuração no GHL

### 1) Entrada de tasks no worker

Você pode usar duas abordagens:

- `TaskCreate` webhook da API (quando já existe app/integration configurada).
- Workflow da subconta com trigger de task criada e ação webhook para `https://SEU_DOMINIO/webhooks/ghl/tasks`.

Payload recomendado (JSON):

```json
{
  "type": "TaskCreate",
  "taskId": "{{task.id}}",
  "locationId": "{{location.id}}",
  "contactId": "{{contact.id}}",
  "assignedTo": "{{task.assignedTo}}",
  "title": "{{task.title}}",
  "body": "{{task.body}}",
  "dueDate": "{{task.dueDate}}"
}
```

Também funciona com payload do Workflow no formato `task.*`, `location.id`, `contact_id` e `user.*`.
Se não vier `taskId`, o worker cria um ID estável de fallback para conseguir agendar o lembrete.

### 2) Notificação interna via API (padrão)

- Defina `NOTIFICATION_MODE=ghl_api`.
- Defina `GHL_API_TOKEN` com token da subconta.
- O worker envia `POST /conversations/messages` com `type=InternalComment`.
- O worker tenta resolver o dono por `location + email/phone/name` para inserir menção (`mentions`).
- Você pode personalizar o texto com placeholders: `{taskTitle}`, `{taskBody}`, `{dueAtLocal}`, `{dueAtUtc}`, `{contactId}`, `{contactPhone}`, `{ownerName}`, `{ownerEmail}`, `{ownerPhone}`, `{locationId}`, `{taskId}`.

### Segurança e proteção de endpoint

- O endpoint `/webhooks/ghl/tasks` usa rate limit de `60 req/min` por IP (configurável em `WEBHOOK_RATE_LIMIT_PER_MINUTE`).
- O endpoint falha fechado sem autenticação por padrão. Se `WEBHOOK_SHARED_SECRET` e `WEBHOOK_BEARER_TOKEN` estiverem vazios, só aceita requisição quando `ALLOW_UNAUTHENTICATED_WEBHOOK=true`.
- O worker limpa fingerprints antigos de idempotência (`webhook_events`) por padrão a cada 1 hora (`WEBHOOK_EVENTS_PURGE_INTERVAL_MS`) com retenção de 7 dias (`WEBHOOK_EVENTS_TTL_DAYS`).

### 3) Notificação via Wazzap API (opcional)

- Defina `NOTIFICATION_MODE=wazzap_api`.
- Defina `WAZZAP_API_KEY` (Bearer key da Wazzap).
- O worker envia para `POST https://api21.wazzap.ai/api/wazzap/send-message` (ou `WAZZAP_API_URL` customizada).
- Destino padrão: telefone do dono (`user.phone` do webhook). Fallback: telefone do contato (`phone`).

### 4) Notificação via Workflow (opcional)

- Crie um Workflow com trigger **Inbound Webhook**.
- Copie a URL desse trigger para `NOTIFICATION_WEBHOOK_URL`.
- Dentro do workflow, adicione ação **Internal Notification**.
- Defina o destinatário para o usuário atribuído da task (usando os campos do payload recebido).

Payload que o worker envia para esse webhook:

```json
{
  "source": "ghl-task-reminder-worker",
  "reminderType": "TASK_DUE_IN_ONE_HOUR",
  "task": {
    "id": "...",
    "title": "...",
    "body": "...",
    "dueAt": "2026-05-26T16:00:00.000Z",
    "remindAt": "2026-05-26T15:00:00.000Z"
  },
  "context": {
    "locationId": "...",
    "contactId": "...",
    "assignedUserId": "..."
  }
}
```

## Execução em VPS com Docker

```bash
docker compose up -d --build
```

## Execução em VPS com systemd (sem Docker)

Arquivo pronto: `deploy/ghl-task-reminder.service`

```bash
sudo cp deploy/ghl-task-reminder.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable ghl-task-reminder
sudo systemctl start ghl-task-reminder
sudo systemctl status ghl-task-reminder
```

## Segurança recomendada

- Configure `WEBHOOK_SHARED_SECRET` ou `WEBHOOK_BEARER_TOKEN`.
- Use HTTPS (Nginx/Caddy + certificado TLS).
- Restrinja origem (IP allowlist) se possível.

## Resiliência

- Idempotência de webhook (evita duplicados).
- Persistência local SQLite.
- Retry exponencial até `MAX_RETRY_ATTEMPTS`.
- Marca task como `cancelled` ao receber `TaskComplete`/`TaskDelete`.

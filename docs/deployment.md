# Implantação em servidor

O modo recomendado é executar uma única instância da API com Docker Compose. A sessão do WhatsApp fica persistida em `./data`, fora da imagem, e o container reinicia automaticamente após falhas ou reinicializações do servidor.

## Requisitos

- Servidor Linux com Docker Engine e o plugin Docker Compose.
- Um domínio apontando para o servidor.
- Proxy reverso com HTTPS, como Caddy, Nginx ou o proxy já utilizado no servidor.
- Somente uma réplica da API usando o diretório de sessão. Duas instâncias não podem compartilhar a mesma sessão do Baileys.

## 1. Preparar a configuração

Na raiz do projeto:

```bash
cp .env.production.example .env.production
```

Edite pelo menos:

```env
PUBLIC_BASE_URL=https://whatsapp-api.seudominio.com
```

O arquivo `.env.production` é ignorado pelo Git e não deve ser enviado para repositórios, imagens ou logs.

## 2. Preparar o volume persistente

O container executa com usuário não privilegiado de UID `1000`:

```bash
mkdir -p data/baileys-auth data/baileys-auth-comarca
sudo chown -R 1000:1000 data
chmod 700 data data/baileys-auth data/baileys-auth-comarca
```

Esses diretórios contêm as credenciais das duas contas de WhatsApp: `baileys-auth` para o serviço financeiro e `baileys-auth-comarca` para o serviço COMARCA. Inclua-o em backups criptografados e restrinja o acesso ao usuário responsável pelo serviço.

## 3. Subir o serviço

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f --tail 100 api
```

O container possui:

- política `restart: unless-stopped`;
- healthcheck em `GET /health`;
- encerramento gracioso de 30 segundos;
- filesystem somente leitura, exceto o volume da sessão e `/tmp`;
- logs Docker limitados a três arquivos de 10 MB;
- porta publicada apenas em `127.0.0.1:3000`.

O Docker inicia novamente o container depois que o servidor reiniciar, desde que o serviço Docker esteja habilitado:

```bash
sudo systemctl enable --now docker
```

## 4. Configurar HTTPS

Não exponha diretamente a porta 3000 para a internet. Um exemplo mínimo usando Caddy é:

```caddyfile
whatsapp-api.seudominio.com {
    reverse_proxy 127.0.0.1:3000
}
```

A rota `POST /api/v1/comarca/reports/send` recebe PDFs em base64 e aceita corpos bem maiores que 1 MB (cerca de 70 MB com os limites padrão). O Caddy não limita o corpo por padrão; no Nginx, ajuste `client_max_body_size` (por exemplo, `client_max_body_size 80m;`).

O valor de `PUBLIC_BASE_URL` deve ser exatamente o endereço HTTPS configurado no proxy. Libere externamente apenas as portas 80 e 443; mantenha a porta 3000 restrita ao próprio servidor.

## 5. Vincular o WhatsApp

Depois da primeira inicialização:

1. Consulte `GET /api/v1/session/status`.
2. Enquanto o estado for `awaiting_qr`, consulte o QR e atualize-o quando `qrExpiresAt` mudar.
3. Leia o QR pelo WhatsApp e aguarde `status: "connected"`.

A sessão continuará conectada após recriar o container porque `./data` é persistente. Veja o fluxo completo em [qrcode_authentication.md](qrcode_authentication.md).

## Operação

Verificar processo e logs:

```bash
docker compose ps
docker compose logs --tail 200 api
curl --fail http://127.0.0.1:3000/health
curl --fail http://127.0.0.1:3000/ready
```

`/health` informa se o processo HTTP está vivo. `/ready` retorna `200` somente quando o provedor de mensagens está conectado; durante o pareamento por QR ele pode retornar `503` sem que o container esteja com defeito.

Atualizar a aplicação:

```bash
git pull
docker compose build --pull
docker compose up -d
```

Parar sem apagar credenciais:

```bash
docker compose down
```

Não use `docker compose down -v` e não remova `./data`, pois isso elimina a sessão persistida e exige novo pareamento.

## Monitoramento recomendado

- Alerte se `/health` falhar por mais de dois minutos.
- Alerte separadamente se `/ready` permanecer indisponível; isso indica WhatsApp desconectado, sessão encerrada ou aguardando QR.
- Monitore espaço em disco e mantenha backup criptografado de `./data`.
- Não configure escalonamento horizontal. Cada conta deve ter uma sessão e um diretório exclusivos.

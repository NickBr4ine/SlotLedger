# SlotLedger

API local de reservas de salas em NestJS e TypeScript. Alice e Bob podem reservar a mesma sala em horários consecutivos. Se os horários se sobrepuserem, uma única reserva vence, mesmo com duas instâncias no mesmo arquivo SQLite.

## Executar a demonstração

Use Node.js com `node:sqlite` habilitado (testado em 22.14.0) e npm. Nessa versão, o aviso `ExperimentalWarning` do SQLite é esperado. Depois da instalação, a demonstração funciona sem rede externa, Docker ou servidor de banco separado. Use apenas dados fictícios.

Na raiz do repositório, execute em um terminal

```sh
npm ci
npm run demo:init
npm run build
npm start
```

O comando `demo:init` cria um arquivo privado `.env` com dois tokens aleatórios de 32 bytes. Não imprime os valores nem sobrescreve um arquivo existente. Ao iniciar, a API prepara o banco e escuta em `http://127.0.0.1:3000/bookings`. Confirme a mensagem `SlotLedger listening` antes de enviar credenciais. Se a porta estiver ocupada, escolha uma livre e use a mesma nos dois terminais. Por exemplo, rode `PORT=13077 npm start` no primeiro e `PORT=13077 npm run demo` no segundo, ajustando também a URL do curl.

Com a porta padrão, rode em outro terminal na mesma pasta

```sh
npm run demo
```

O [cliente de exemplo](scripts/demo.cjs) usa uma sala nova a cada execução. Confere o `401` anônimo, cria uma reserva de Alice, confirma que Bob vê uma lista vazia e recebe `404` ao tentar cancelá-la e `409` ao tentar ocupar o horário. Por fim, Alice cancela a própria reserva e verifica que saiu da lista. A saída mostra as requisições, os status e a reserva fictícia. Para ver os dados persistirem manualmente, use o exemplo abaixo e reinicie a API com Ctrl+C e `npm start` antes de consultar.

### Experimentar pelo terminal

No Bash ou Zsh, com o `.env` gerado localmente e a porta padrão, use a função abaixo. O cabeçalho vai pela entrada padrão do curl. Mantenha o rastreamento do shell desativado e evite imprimir as variáveis.

```sh
set +x
. ./.env
url=http://127.0.0.1:3000/bookings
slotledger_request() {
  printf 'Authorization: Bearer %s\n' "$1" | curl -sS -i -H @- "${@:2}"
}
slotledger_request "$ALICE_TOKEN" "$url" -H 'Content-Type: application/json' \
  -d '{"room":"blue-room","start":"2030-01-10T09:00:00Z","end":"2030-01-10T10:00:00Z"}'
slotledger_request "$ALICE_TOKEN" "$url?room=blue-room"
slotledger_request "$BOB_TOKEN" "$url?room=blue-room"
# Substitua ID pelo id retornado no POST
slotledger_request "$ALICE_TOKEN" -X DELETE "$url/ID"
```

### Configuração

| Variável | Uso |
| --- | --- |
| `ALICE_TOKEN`, `BOB_TOKEN` | Dois valores distintos de 64 caracteres hexadecimais minúsculos. A API recusa iniciar se algum faltar ou for inválido. |
| `SLOTLEDGER_DB` | Padrão `./slotledger.sqlite`, relativo ao diretório de execução. Use um arquivo dedicado em uma pasta local existente e privada. |
| `PORT` | Padrão `3000`. Para uma segunda instância, rode `PORT=3001 npm start` na mesma pasta. |

O ambiente do processo tem precedência sobre `.env`. Todas as instâncias devem usar os mesmos tokens para as mesmas identidades e o mesmo arquivo de banco. Proteja os dois arquivos. O Git ignora `.env*`, `*.sqlite` e seus arquivos auxiliares. Para trocar os tokens, pare as instâncias, guarde o `.env` antigo fora do projeto em local privado, gere outro e reinicie todas. As reservas permanecem ligadas a `alice` ou `bob`.

## Contrato HTTP

Agora todas as rotas exigem `Authorization: Bearer <token>`. Credencial ausente ou inválida retorna `401` antes de ler o JSON. Só o token define o proprietário. A resposta de reserva mantém exatamente `id` (UUID), `room`, `start` e `end`. A API omite o proprietário e retorna erros com `statusCode` e `message`.

| Requisição | Sucesso | Outros resultados |
| --- | --- | --- |
| `POST /bookings` | `201` e a reserva | `400` para dados inválidos, `409` se qualquer pessoa já ocupa a sala nesse intervalo |
| `GET /bookings` | `200` e apenas as reservas do usuário, por início crescente. Filtro opcional `?room=blue-room` | `400` para sala inválida |
| `DELETE /bookings/:id` | `204` sem corpo, libera o horário | `404` para ID desconhecido, já cancelado ou de outra pessoa |

Envie `application/json` com exatamente `room`, `start` e `end`. O limite do JSON é 4 KiB (`413`), sem compressão (`415` para codificação não suportada). O nome da sala tem de 1 a 64 letras ASCII minúsculas ou dígitos, com hífens simples entre grupos. Os horários devem estar em UTC com segundos, fração opcional de 1 a 3 dígitos e sufixo `Z`. A saída sempre tem milissegundos. O fim deve ser posterior ao início.

Reenviar o mesmo POST enquanto a reserva existir retorna `409`. Se a conexão cair após a gravação, consulte a lista para conferir o resultado. Um bloqueio prolongado do banco pode retornar `503`. Tente de novo após a liberação.

## Como a persistência funciona

- [Autenticação](src/auth.ts) compara os tokens em tempo constante e associa uma identidade à requisição. [O controlador](src/app.ts) valida a entrada com [as regras de datas e salas](src/booking.ts). O cliente não pode escolher o proprietário no corpo.
- [Ledger](src/ledger.ts) usa SQL parametrizado. A consulta filtra o dono no banco. O cancelamento usa um único `DELETE` por ID e dono. Cada gravação é uma instrução atômica.
- [O esquema](src/database.ts) guarda tempos como milissegundos inteiros desde a época Unix. A tabela estrita valida dono, sala e intervalo. Índices por sala e início e por dono e início atendem às consultas. O gatilho de inserção verifica todas as reservas da sala sob o bloqueio de escrita do SQLite. Como o banco serializa os escritores, uma segunda conexão verifica o resultado já confirmado pela primeira. O gatilho rejeita atualizações diretas. Para reagendar, cancele e crie outra reserva em duas operações separadas.
- Os intervalos são `[início, fim)`. Há conflito quando `novo.início < existente.fim` e `existente.início < novo.fim`. Igualdade na borda é permitida. Só a rejeição por sobreposição vira `409`.
- No início, `BEGIN IMMEDIATE` serializa a leitura de `PRAGMA user_version` e a criação do esquema v1 em uma transação. Um banco v1 é reaberto com os dados existentes. Versões desconhecidas impedem a inicialização. A versão anterior da aplicação usava apenas memória, sem esquema ou dados em disco para migrar.

### Cópia e restauração local

Encerre normalmente **todas** as instâncias e aguarde sua saída. Com o banco padrão, copie o arquivo para um destino novo e restaure em outro caminho. Por exemplo, no Bash ou Zsh, com nomes ainda livres

```sh
cp -n slotledger.sqlite backup.sqlite &&
cp -n backup.sqlite restored.sqlite &&
SLOTLEDGER_DB=./restored.sqlite npm start
```

Confira as reservas restauradas com o mesmo usuário. Para voltar ao original, encerre e rode `npm start` sem a variável. Esse procedimento pressupõe banco fechado normalmente e sem gravações em curso.

## Verificar

```sh
npm test
npm ls body-parser proxy-addr multer qs @nestjs/platform-express
npm audit --omit=dev
npm audit
```

`npm test` compila e usa bancos temporários, tokens descartáveis e portas de loopback atribuídas pelo sistema. Dispensa o `.env` e uma API já rodando. A auditoria consulta o registro npm.

- [Fluxo original](test/bookings.test.cjs) cobre validação, ordenação, filtros, limites consecutivos, sobreposição, cancelamento e reenvio.
- [Integração HTTP](test/persistence.test.cjs) inicia dois processos reais sobre o mesmo arquivo, disputa um intervalo com 1 ms de sobreposição, exige um `201` e um `409` e reconfere o estado após reinícios. Também verifica isolamento, negações de acesso, limites e proteção de credenciais.
- [Banco](test/database.test.cjs) verifica restrições por SQL direto, criação e reabertura do esquema, recusa de versão futura, bloqueio sem gravação parcial e restauração em outro arquivo.

## Limites do piloto

Demonstração em loopback para baixo volume, sob controle de um único operador. Os dois tokens estáticos não expiram. Quem lê o arquivo de credenciais pode atuar como ambos. O conflito revela que a sala está ocupada. Não há TLS, gestão de contas, limitação de requisições, paginação, métricas ou recuperação automática. O SQLite síncrono pode bloquear o processo durante uma consulta ou ao aguardar outro escritor (espera configurada em 2 s). Use disco local com bloqueio de arquivos, evite volumes de rede e mantenha o banco fora do alcance de terceiros. Carga de produção, implantação compartilhada e publicação ficam fora deste piloto.

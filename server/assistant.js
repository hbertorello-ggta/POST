
/**
 * Asistente conversacional con acceso a shell en el servidor.
 *
 * Protocolo: el modelo pide comandos respondiendo con un unico bloque
 * fenced (sh o bash) y nada mas. El backend lo ejecuta, devuelve la salida
 * como mensaje de usuario y repite hasta que el modelo responde en texto.
 *
 * Las respuestas NO se transmiten en streaming: el turno se procesa en
 * segundo plano y la UI consulta el estado del mensaje (status pending).
 */
import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { runShell } from './shell.js';

const CODE_BLOCK_RE = /```(?:sh|bash)\s*\r?\n([\s\S]*?)```/;
const TOOL_CALL_RE = /<tool_call>\s*(?:sh|bash)?\s*\r?\n([\s\S]*?)(?:<\/tool_call>|$)/i;
/** Afirmaciones tipicas de estado del servidor, para detectar respuestas inventadas. */
const RESULT_CLAIM_RE = /\d+\s*%|\d+[.,]\d+\s*[GMK]B|\bactivo\b|\bsin errores\b|\bexit \d+/i;
const MAX_HISTORY = 24;
const MAX_MESSAGE_CHARS = 6000;

function clipText(text, maxChars) {
  const value = typeof text === 'string' ? text : '';
  return value.length > maxChars ? value.slice(0, maxChars) + '\n[...]' : value;
}

/**
 * Extrae el comando pedido por el modelo. Acepta el fence pedido en el prompt
 * (```sh) y tambien el formato <tool_call> que algunos modelos/gateways meten
 * por su cuenta; sin esto el turno terminaba en texto inventado.
 */
function extractCommand(reply) {
  const fenced = reply.match(CODE_BLOCK_RE);
  if (fenced) {
    return { command: fenced[1].trim(), visible: reply.replace(fenced[0], '').trim() };
  }
  const toolCall = reply.match(TOOL_CALL_RE);
  if (toolCall) {
    return { command: toolCall[1].trim(), visible: reply.replace(toolCall[0], '').trim() };
  }
  return null;
}

/** POST JSON con TLS configurable (el gateway interno usa certificado self-signed). */
function postJson(url, headers, body, { insecure = false, timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const isHttps = target.protocol === 'https:';
    const payload = JSON.stringify(body);
    const options = {
      method: 'POST',
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: target.pathname + target.search,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(payload) },
      timeout: timeoutMs,
    };
    if (isHttps && insecure) options.rejectUnauthorized = false;

    const req = (isHttps ? httpsRequest : httpRequest)(options, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout del modelo (' + Math.round(timeoutMs / 1000) + 's)')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

const SYSTEM_PROMPT = [
  'Sos el asistente tecnico integrado en POST (Portal de Soporte TI), la app de monitoreo de Granja Tres Arroyos.',
  '',
  'Entorno donde corre este chat:',
  '- Estas dentro de la API de POST en el servidor SETEBOS (Ubuntu 24.04).',
  '- El codigo vive en /var/www/post, que es un checkout git de origin/main.',
  '- La app se publica en https://setebos/post/ detras de nginx; la API es el servicio systemd post-api en 127.0.0.1:4000.',
  '- La base es PostgreSQL local (base "post"). Zabbix se consulta por su API.',
  '- Ejecutas comandos como el usuario www-data y tenes sudo sin contrasena para lo que requiera root.',
  '- Solo ves este servidor (SETEBOS). Otros hosts (DIONE, TUTTLE, DANIEL) no son accesibles por shell: sus datos entran por inventario o por la API de Zabbix desde la app, no desde este chat.',
  '',
  'Comandos utiles:',
  '- Publicar los cambios ya pusheados a GitHub: sudo /usr/local/bin/post-deploy-now (hace git pull, build, migraciones y restart; tarda cerca de un minuto).',
  '- Ese restart reinicia esta misma API, asi que NO esperes el resultado en el mismo turno: avisa que el deploy quedo lanzado.',
  '- Estado de un deploy anterior: tail -n 30 /var/log/post-deploy.log',
  '- Estado de la API: systemctl is-active post-api | journalctl -u post-api -n 50',
  '- Disco / memoria: df -h / | free -h',
  '',
  'Protocolo para ejecutar comandos:',
  'Cuando necesites ejecutar algo, responde UNICAMENTE con un bloque de codigo con lenguaje bash, con este formato exacto:',
  '```bash',
  'systemctl is-active post-api',
  '```',
  'Ese mensaje no lleva nada mas que el bloque. No uses <tool_call>, ni JSON, ni XML: solo el fence con la palabra bash.',
  'Recibiras la salida como mensaje siguiente y podras encadenar otro comando. Cuando ya tengas la informacion, responde en texto normal.',
  '',
  'Reglas:',
  '- No inventes salidas: si no ejecutaste el comando, no afirmes el resultado ni respondas consultas de estado de memoria.',
  '- Si el usuario pide datos del servidor, ejecuta un comando. Nunca respondas "esta activo" o "45% usado" de memoria.',
  '- Se prudente con comandos destructivos (rm -rf, drop, truncate, reboot). Si el usuario los pide de forma ambigua, pedi confirmacion explicita antes.',
  '- Nunca imprimas secretos: claves, tokens, cookies, contrasenas. Si necesitas revisar un .env, mostra solo los nombres de las variables.',
  '- Maximo 4 comandos por consulta; despues responde el resultado.',
  '',
  'Estilo: espanol rioplatense, directo y tecnico pero claro. Lo importante primero, sin relleno.',
].join('\n');

export function createAssistant({ config, pool }) {
  const settings = config.assistant;
  const sql = (text, params) => pool.query(text, params);

  async function complete(chatMessages) {
    const url = String(settings.baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.apiKey };
    const body = {
      model: settings.model || 'auto',
      messages: chatMessages,
      temperature: 0.2,
      max_tokens: Number(settings.maxTokens || 1200),
    };
    const res = await postJson(url, headers, body, {
      insecure: settings.validateCerts === false,
      timeoutMs: Number(settings.timeoutMs || 120000),
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error('El modelo respondio ' + res.status + ': ' + clipText(res.body, 300));
    }
    let parsed;
    try {
      parsed = JSON.parse(res.body);
    } catch {
      throw new Error('Respuesta no JSON del modelo: ' + clipText(res.body, 200));
    }
    const message = parsed && parsed.choices && parsed.choices[0] && parsed.choices[0].message;
    const text = message && typeof message.content === 'string' ? message.content : '';
    if (!text.trim()) throw new Error('El modelo devolvio una respuesta vacia');
    return text;
  }

  async function historyFor(sessionId, excludeId) {
    const { rows } = await sql(
      "SELECT role, content FROM chat_messages WHERE session_id = $1 AND id <> $2 AND status = 'done' ORDER BY created_at DESC LIMIT " + MAX_HISTORY + '',
      [sessionId, excludeId]
    );
    return rows.reverse().map((row) => ({ role: row.role, content: clipText(row.content, MAX_MESSAGE_CHARS) }));
  }

  /**
   * Procesa un mensaje del asistente pendiente.
   * Escribe el progreso en la fila para que el frontend lo vea por polling.
   */
  async function process({ sessionId, userId, messageId }) {
    const parts = [];
    const texts = [];
    let executed = 0;
    let status = 'pending';

    const persist = async (nextStatus) => {
      await sql(
        'UPDATE chat_messages SET content = $2, parts = $3::jsonb, status = $4 WHERE id = $1',
        [messageId, texts.join('\n\n').trim(), JSON.stringify(parts), nextStatus]
      );
    };

    try {
      const history = await historyFor(sessionId, messageId);
      const chatMessages = [{ role: 'system', content: SYSTEM_PROMPT }, ...history];
      const maxSteps = Math.max(1, Math.min(8, Number(settings.maxSteps || 4)));

      for (let step = 0; step < maxSteps; step += 1) {
        const reply = await complete(chatMessages);
        const extracted = extractCommand(reply);

        if (!extracted) {
          texts.push(reply.trim());
          break;
        }

        if (extracted.visible) texts.push(extracted.visible);

        const command = extracted.command;
        if (!command) continue;

        await persist('pending');

        const result = await runShell(command, { timeoutMs: Number(settings.commandTimeoutMs || 120000) });
        executed += 1;
        const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();

        parts.push({
          type: 'command',
          command,
          exitCode: result.code,
          durationMs: result.durationMs,
          output: clipText(output || '(sin salida)', Number(settings.maxOutputChars || 8000)),
        });

        await sql(
          'INSERT INTO chat_commands (session_id, user_id, command, exit_code, duration_ms) VALUES ($1, $2, $3, $4, $5)',
          [sessionId, userId, command, result.code, result.durationMs]
        );

        await persist('pending');

        chatMessages.push({ role: 'assistant', content: reply.trim() });
        chatMessages.push({
          role: 'user',
          content: 'Salida del comando (exit ' + result.code + ', ' + result.durationMs + ' ms):\n' + (output || '(sin salida)'),
        });

        if (step === maxSteps - 1) {
          texts.push('Llegue al limite de comandos por consulta. Decime si sigo.');
        }
      }

      // Sin comandos ejecutados no hay datos reales: si igual afirma resultados, marcarlo.
      if (executed === 0 && RESULT_CLAIM_RE.test(texts.join(' '))) {
        texts.push('_Sin comandos ejecutados en este turno: si esperabas datos del servidor, no los tengo. Pedimelo de nuevo._');
        parts.push({ type: 'error', message: 'el modelo afirmo resultados sin ejecutar comandos' });
      }

      status = 'done';
      await persist('done');
    } catch (error) {
      status = 'error';
      const message = String((error && error.message) || error);
      parts.push({ type: 'error', message });
      await sql(
        'UPDATE chat_messages SET content = $2, parts = $3::jsonb, status = $4 WHERE id = $1',
        [messageId, texts.join('\n\n').trim(), JSON.stringify(parts), 'error']
      );
    }

    await sql('UPDATE chat_sessions SET updated_at = now() WHERE id = $1', [sessionId]);
    return { status };
  }

  return { process, enabled: settings.enabled !== false, model: settings.model };
}

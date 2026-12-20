import express from 'express';
import { parseArxivId } from '../shared/arxiv';
import type { ApiErrorBody } from '../shared/types';
import { ApiError } from './errors';
import { loadPaper } from './paperStore';

const app = express();
app.get('/api/health', (_req, res) => { res.json({ ok: true }); });

app.get('/api/paper/:id', async (req, res) => {
  const send = (status: number, code: ApiErrorBody['error']['code'], message: string) =>
    res.status(status).json({ error: { code, message } } satisfies ApiErrorBody);
  const id = parseArxivId(req.params.id);
  if (!id) return send(400, 'bad_id', 'That does not look like an arXiv link or ID.');
  try {
    res.json(await loadPaper(id));
  } catch (e) {
    if (e instanceof ApiError) return send(e.status, e.code, e.message);
    console.error(e);
    send(500, 'internal', 'Something went wrong while reading this paper.');
  }
});

app.listen(8787, () => console.log('API listening on http://localhost:8787'));

// Подменный Supabase для проверок в браузере: ничего не уходит на настоящий сервер.
module.exports = function fake() {
  const db = { members: new Map(), invites: new Map(), priv: new Map(), team: new Map(), state: new Map(), profiles: new Map(), pw: new Map(), calls: [] };
  let n = 0;
  db.sockets = []; db.rtJoins = 0; db.rtOff = false;
  const ping = () => { for (const ws of db.sockets) ws.send(JSON.stringify({ topic: 'realtime:team-boards', event: 'broadcast', payload: { type: 'broadcast', event: 'changed', payload: {} }, ref: null })); };
  db.ping = ping;
  async function install(page, uid, nick) {
    await page.routeWebSocket(/supabase\.co\/realtime/, (ws) => {
      if (db.rtOff) { ws.close(); return; }
      ws.onMessage((raw) => { const m = JSON.parse(raw);
        if (m.event === 'phx_join') { db.rtJoins++; db.calls.push(['rt-join', uid, m.payload.access_token, m.payload.config.private]); db.sockets.push(ws); ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref })); }
        else if (m.event === 'heartbeat') ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref }));
      });
      ws.onClose(() => { db.sockets = db.sockets.filter((x) => x !== ws); });
    });
    await page.route(/supabase\.co/, async (route) => {
      const req = route.request(), u = new URL(req.url()), path = u.pathname, m = req.method();
      const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
      const send = (body, status = 200) => route.fulfill({ status, headers: H, body: body === undefined ? '' : JSON.stringify(body) });
      if (m === 'OPTIONS') return send(undefined, 204);
      if (path.includes('/storage/v1/object/')) { // Storage: корзина card-images, права как в миграции (упрощённо)
        db.files = db.files || new Map(); db.storeLog = db.storeLog || [];
        const key = decodeURIComponent(path.replace(/^.*\/storage\/v1\/object\/(authenticated\/)?card-images\//, ''));
        const auth = req.headers()['authorization'];
        db.storeLog.push([m, key, uid, auth]);
        if (auth !== 'Bearer tok-' + uid) return send({ statusCode: '403', error: 'Unauthorized' }, 403);
        const [kind, owner] = key.split('/');
        const mine = (kind === 'u' && owner === uid) || (kind === 'b' && (!db.storeDeny || !db.storeDeny.has(owner)));
        if (m === 'POST') {
          if (!mine || !/\.(webp|jpg)$/.test(key)) return send({ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }, 400);
          if (db.files.has(key)) return send({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }, 400);
          const buf = req.postDataBuffer(); if (buf.length > 2097152) return send({ statusCode: '413', error: 'Payload too large' }, 413);
          db.files.set(key, { buf, type: req.headers()['content-type'], uid }); return send({ Key: 'card-images/' + key });
        }
        if (m === 'GET') { const f = db.files.get(key); if (!f) return send({ statusCode: '404', error: 'not_found' }, 400); return route.fulfill({ status: 200, headers: { ...H, 'content-type': f.type }, body: f.buf }); }
        if (m === 'DELETE') { if (mine) db.files.delete(key); return send({}); }
      }
      const body = req.postData() ? JSON.parse(req.postData()) : null, q = Object.fromEntries(u.searchParams);
      if (path.endsWith('/client_errors')) { db.errors = db.errors || []; db.errors.push({ uid, auth: req.headers()['authorization'], prefer: req.headers()['prefer'], ...body }); return send(undefined, 201); }
      if (path.endsWith('/rpc/register')) return send({ nick });
      if (path.endsWith('/consents')) { // журнал согласий; без записей — «согласие уже есть», если тест не просит иначе (db.needConsent)
        db.consents = db.consents || new Map(); const list = db.consents.get(uid) || [];
        if (m === 'POST') { list.push(body); db.consents.set(uid, list); return send(undefined, 201); }
        const last = list[list.length - 1];
        return send(last ? [last] : db.needConsent ? [] : [{ action: 'accept', version: db.consentV || '2026-12-13' }]); }
      if (path.endsWith('/auth/v1/user') && m === 'PUT') { db.calls.push(['pw', uid, body.password]); db.pw.set(uid, body.password); return send({ id: uid }); }
      if (path.endsWith('/auth/v1/token') && db.pw.has(uid) && body?.password !== db.pw.get(uid)) return send({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      if (path.endsWith('/auth/v1/token')) return send({ access_token: 'tok-' + uid, refresh_token: 'r', expires_in: 3600, user: { id: uid, email: nick + '@users.regime.app', user_metadata: { nick } } });
      if (path.endsWith('/auth/v1/logout')) return send({});
      if (path.endsWith('/user_state')) { if (m === 'GET') { const s = db.state.get(uid); return send(s ? [s] : []); } const row = { state: body.state, updated_at: new Date(Date.now() + ++n).toISOString() }; db.state.set(uid, row); return send([{ updated_at: row.updated_at }]); }
      if (!db.profiles.has(uid)) db.profiles.set(uid, { id: uid, nick, name: null, title: null });
      if (path.endsWith('/profiles')) {
        if (m === 'PATCH') { const id = q.id.slice(3); if (id !== uid) return send([]); db.calls.push(['patch', uid, body]); Object.assign(db.profiles.get(uid), { name: body.name, title: body.title }); return send(undefined, 204); }
        return send([...db.profiles.values()]);
      }
      if (path.endsWith('/messages')) { if (m === 'POST') { db.msgs = db.msgs || []; db.msgs.push({ from: uid, ...body }); return send([], 201); } return send([]); }
      const mem = (id) => { if (!db.members.has(id)) db.members.set(id, new Map()); return db.members.get(id); };
      const isMem = (id, u = uid) => mem(id).has(u);
      const fail = (message, status = 400) => send({ code: 'P0001', message }, status);
      if (path.endsWith('/team_boards')) {
        if (m === 'GET') { let rows = [...db.team.values()].filter((r) => !db.priv.get(r.id) || isMem(r.id));
          if (q.id?.startsWith('in.(')) { const ids = q.id.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')); rows = rows.filter((r) => ids.includes(r.id)); }
          const withData = !q.select || q.select.includes('data'); db.calls.push(['get-boards', withData, rows.length, uid]);
          return send(withData ? rows : rows.map(({ data, ...r }) => r)); }
        if (m === 'POST') { if (db.team.has(body.id)) return send([], 201); const row = { id: body.id, version: 1, owner_id: uid, data: { ...body.data, space: 'team' } }; db.team.set(body.id, row); db.priv.set(body.id, !!body.private); mem(body.id).set(uid, 'owner'); db.calls.push(['post', uid, body.id, !!body.private]); setTimeout(ping, 0); return send([row], 201); }
        if (m === 'PATCH') { const id = q.id.slice(3), v = +q.version.slice(3), row = db.team.get(id); db.calls.push(['patch-board', uid, id]); if (!row || row.version !== v || !isMem(id)) return send([]); row.version++; row.data = { ...body.data, space: 'team' }; setTimeout(ping, 0); return send([row]); }
      }
      if (path.endsWith('/rpc/board_directory')) return send([...db.team.values()].map((r) => { const ms = mem(r.id), p = !!db.priv.get(r.id), me = ms.has(uid);
        return { id: r.id, title: r.data.title, private: p, owner_id: r.owner_id, member_count: ms.size, members: !p || me ? [...ms.keys()] : null, is_member: me, invited_by: db.invites.get(r.id + ':' + uid) || null, invited: me ? [...db.invites.keys()].filter((k) => k.startsWith(r.id + ':')).map((k) => k.slice(r.id.length + 1)) : null }; }));
      if (path.endsWith('/rpc/join_board')) { const id = body.bid; if (!db.team.has(id)) return fail('not_found'); if (db.priv.get(id) && !db.invites.has(id + ':' + uid)) return fail('invite_required', 403); mem(id).set(uid, 'member'); db.invites.delete(id + ':' + uid); return send(null, 204); }
      if (path.endsWith('/rpc/invite_to_board')) { if (!isMem(body.bid)) return fail('not_member', 403); if (!isMem(body.bid, body.uid)) db.invites.set(body.bid + ':' + body.uid, uid); return send(null, 204); }
      if (path.endsWith('/rpc/leave_board')) { const id = body.bid, t = body.uid || uid, own = db.team.get(id).owner_id; if (t === own) return fail('owner_stays', 403); if (t !== uid && uid !== own) return fail('not_owner', 403); mem(id).delete(t); return send(null, 204); }
      if (path.endsWith('/rpc/add_board_member')) { if (db.team.get(body.bid)?.owner_id !== uid) return fail('not_owner', 403); mem(body.bid).set(body.uid, 'member'); db.invites.delete(body.bid + ':' + body.uid); return send(null, 204); }
      if (path.endsWith('/rpc/set_board_private')) { if (db.team.get(body.bid)?.owner_id !== uid) return fail('not_owner', 403); db.priv.set(body.bid, body.val); return send(null, 204); }
      if (path.endsWith('/board_invites') && m === 'DELETE') { db.invites.delete(q.board_id.slice(3) + ':' + q.user_id.slice(3)); return send(null, 204); }
      return send({ message: 'not faked: ' + m + ' ' + path }, 500);
    });
  }
  return { db, install };
};

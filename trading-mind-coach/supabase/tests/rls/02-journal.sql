-- Journal y operaciones: cada usuario ve y cambia solo lo suyo; una entrada
-- compartida con un amigo se puede leer, pero no cambiar.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       tests.crear_usuario('carla@test.local') as carla,
       gen_random_uuid() as journal_ana,
       gen_random_uuid() as op_ana;
grant select on ids to authenticated;

insert into journal_entries (id, user_id, entry_date) select journal_ana, ana, '2026-12-10' from ids;
insert into operations (id, journal_entry_id, user_id, entry_date, symbol, direction, pnl)
select op_ana, journal_ana, ana, '2026-12-10', 'NQ', 'long', 250 from ids;
-- Beto y Ana son amigos; Carla no es amiga de nadie.
insert into friend_requests (from_user, to_user, status) select ana, beto, 'accepted' from ids;

-- Sin compartir: Beto no ve nada de Ana.
select tests.como((select beto from ids));
select tests.afirmar((select count(*) from journal_entries) = 0, 'Beto no ve el journal de Ana');
select tests.afirmar((select count(*) from operations) = 0, 'Beto no ve las operaciones de Ana');
select tests.afirmar(
  tests.filas($$update journal_entries set directriz = 'hackeado'$$) = 0,
  'Beto no puede cambiar el journal de Ana'
);
select tests.afirmar(
  tests.filas($$delete from operations$$) = 0,
  'Beto no puede borrar las operaciones de Ana'
);
select tests.debe_fallar(
  $$insert into journal_entries (user_id, entry_date) select ana, '2026-12-11' from ids$$,
  'Beto no puede crear un journal a nombre de Ana'
);
select tests.debe_fallar(
  $$insert into operations (journal_entry_id, user_id, entry_date, symbol) select journal_ana, ana, '2026-12-10', 'ES' from ids$$,
  'Beto no puede crear una operación a nombre de Ana'
);
-- Hallazgo: la política «own operations» solo mira user_id, no de quién es el
-- journal. Beto puede colgar una operación suya del journal de Ana, y quien
-- reciba ese journal compartido la vería como si fuera de Ana.
select tests.pendiente(
  tests.falla_con($$insert into operations (journal_entry_id, user_id, entry_date, symbol) select journal_ana, beto, '2026-12-10', 'ES' from ids$$),
  'Beto no puede colgar una operación suya del journal de Ana'
);
select tests.como_admin();
delete from operations where user_id = (select beto from ids);

-- Ana comparte el día con Beto (su amigo).
-- Hallazgo: la política de insert de journal_shares lee journal_entries, cuya
-- política «shared entries readable by recipient» vuelve a leer journal_shares.
-- Postgres corta ese ciclo con «infinite recursion detected in policy for
-- relation journal_shares», así que compartir un journal desde la app falla.
select tests.como((select ana from ids));
select tests.pendiente(
  tests.funciona($$insert into journal_shares (journal_entry_id, from_user, to_user) select journal_ana, ana, beto from ids$$),
  'Ana puede compartir su journal con un amigo'
);
-- Mientras siga la recursión, todo insert en journal_shares falla con 42P17,
-- así que los rechazos de abajo (no amigos) van como PENDIENTE: pasarían por
-- el error equivocado.
-- Para seguir probando la lectura, el share se crea como admin si falló.
select tests.como_admin();
insert into journal_shares (journal_entry_id, from_user, to_user)
select journal_ana, ana, beto from ids on conflict do nothing;
select tests.como((select ana from ids));
select tests.pendiente(
  tests.falla_con($$insert into journal_shares (journal_entry_id, from_user, to_user) select journal_ana, ana, carla from ids$$),
  'Ana no puede compartir con alguien que no es su amigo'
);

select tests.como((select beto from ids));
select tests.afirmar((select count(*) from journal_entries) = 1, 'Beto lee el journal compartido');
select tests.afirmar((select count(*) from operations) = 1, 'Beto lee las operaciones del journal compartido');
select tests.afirmar(
  tests.filas($$update journal_entries set directriz = 'hackeado'$$) = 0,
  'Beto no puede cambiar el journal compartido'
);
select tests.afirmar(
  tests.filas($$update operations set pnl = 99999$$) = 0,
  'Beto no puede cambiar el P&L de las operaciones compartidas'
);
insert into entry_feedback (journal_entry_id, author_id, message) select journal_ana, beto, 'Buen trade' from ids;
select tests.afirmar(true, 'Beto deja feedback en el journal compartido');

select tests.como((select carla from ids));
select tests.afirmar((select count(*) from journal_entries) = 0, 'Carla no ve el journal compartido con Beto');
select tests.afirmar((select count(*) from entry_feedback) = 0, 'Carla no ve el feedback del journal');
select tests.debe_fallar(
  $$insert into entry_feedback (journal_entry_id, author_id, message) select journal_ana, carla, 'spam' from ids$$,
  'Carla no puede dejar feedback en un journal que no ve'
);
select tests.pendiente(
  tests.falla_con($$insert into journal_shares (journal_entry_id, from_user, to_user) select journal_ana, carla, carla from ids$$),
  'Carla no puede compartirse a sí misma el journal de Ana'
);

-- Ana sí ve el feedback de su journal.
select tests.como((select ana from ids));
select tests.afirmar((select count(*) from entry_feedback) = 1, 'Ana ve el feedback de su journal');

rollback;

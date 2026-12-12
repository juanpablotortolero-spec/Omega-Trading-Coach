-- Storage: capturas del journal (carpeta = id del usuario) y archivos de
-- Ágoras (carpeta = id del Ágora). Supabase Storage guarda cada archivo como
-- una fila de storage.objects, así que las políticas se prueban igual que en
-- una tabla.
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       tests.crear_usuario('carla@test.local') as carla,
       gen_random_uuid() as journal_ana,
       gen_random_uuid() as agora_ana;
grant select on ids to authenticated;

select tests.afirmar(
  (select count(*) from storage.buckets where id in ('journal-screenshots', 'agora-files')) = 2,
  'existen los buckets journal-screenshots y agora-files'
);

-- Datos: journal de Ana compartido con Beto, y un Ágora con Ana y Beto.
insert into journal_entries (id, user_id, entry_date) select journal_ana, ana, '2026-12-10' from ids;
insert into friend_requests (from_user, to_user, status) select ana, beto, 'accepted' from ids;
insert into journal_shares (journal_entry_id, from_user, to_user) select journal_ana, ana, beto from ids;
insert into agoras (id, name, owner_id) select agora_ana, 'Ágora de Ana', ana from ids;
insert into agora_members (agora_id, user_id, role)
select agora_ana, ana, 'admin' from ids union all select agora_ana, beto, 'member' from ids;

-- Capturas del journal
select tests.como((select ana from ids));
insert into storage.objects (bucket_id, name, owner)
select 'journal-screenshots', ana || '/2026-12-10/entrada.png', ana from ids;
insert into storage.objects (bucket_id, name, owner)
select 'journal-screenshots', ana || '/2026-12-09/otro-dia.png', ana from ids;
select tests.afirmar(true, 'Ana sube capturas a su carpeta');
select tests.debe_fallar(
  $$insert into storage.objects (bucket_id, name, owner) select 'journal-screenshots', beto || '/2026-12-10/x.png', ana from ids$$,
  'Ana no puede subir capturas a la carpeta de Beto'
);

select tests.como((select beto from ids));
select tests.afirmar(
  (select count(*) from storage.objects where bucket_id = 'journal-screenshots') = 1,
  'Beto ve solo la captura del día que Ana le compartió'
);
select tests.afirmar(
  tests.filas($$delete from storage.objects where bucket_id = 'journal-screenshots'$$) = 0,
  'Beto no puede borrar capturas de Ana'
);

select tests.como((select carla from ids));
select tests.afirmar(
  (select count(*) from storage.objects where bucket_id = 'journal-screenshots') = 0,
  'Carla no ve capturas ajenas'
);

-- Archivos de Ágoras
select tests.como((select beto from ids));
insert into storage.objects (bucket_id, name, owner)
select 'agora-files', agora_ana || '/plan.pdf', beto from ids;
select tests.afirmar(true, 'un miembro sube un archivo al Ágora');

select tests.como((select carla from ids));
select tests.afirmar(
  (select count(*) from storage.objects where bucket_id = 'agora-files') = 0,
  'quien no es miembro no ve los archivos del Ágora'
);
select tests.debe_fallar(
  $$insert into storage.objects (bucket_id, name, owner) select 'agora-files', agora_ana || '/spam.pdf', carla from ids$$,
  'quien no es miembro no puede subir archivos al Ágora'
);
select tests.afirmar(
  tests.filas($$delete from storage.objects where bucket_id = 'agora-files'$$) = 0,
  'quien no es miembro no puede borrar archivos del Ágora'
);

select tests.como((select ana from ids));
select tests.afirmar(
  (select count(*) from storage.objects where bucket_id = 'agora-files') = 1,
  'la dueña ve los archivos de su Ágora'
);
select tests.afirmar(
  tests.filas($$delete from storage.objects where bucket_id = 'agora-files'$$) = 1,
  'la dueña puede borrar archivos de su Ágora'
);

select tests.como_anon();
select tests.afirmar((select count(*) from storage.objects) = 0, 'anon no ve ningún archivo');

rollback;

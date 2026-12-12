-- Social: perfiles, solicitudes de amistad y Ágoras (miembros, mensajes y
-- archivos).
begin;

create temp table ids on commit drop as
select tests.crear_usuario('ana@test.local') as ana,
       tests.crear_usuario('beto@test.local') as beto,
       tests.crear_usuario('carla@test.local') as carla,
       tests.crear_usuario('dani@test.local') as dani,
       gen_random_uuid() as agora_ana;
grant select on ids to authenticated;

-- Perfiles: el trigger de alta crea uno por usuario.
select tests.afirmar((select count(*) from profiles) = 4, 'el alta de un usuario le crea su perfil');

select tests.como((select carla from ids));
select tests.afirmar((select count(*) from profiles) = 1, 'sin amigos ni Ágoras, Carla solo ve su perfil');
select tests.afirmar(
  tests.filas($$update profiles set display_name = 'hackeado' where id <> (select carla from ids)$$) = 0,
  'Carla no puede cambiar el perfil de otro'
);
select tests.afirmar(
  (select count(*) from find_profile_by_email('ANA@test.local ')) = 1,
  'find_profile_by_email encuentra un perfil por el correo exacto'
);

-- Solicitudes de amistad
select tests.como((select ana from ids));
insert into friend_requests (from_user, to_user) select ana, beto from ids;
select tests.afirmar(true, 'Ana le manda una solicitud a Beto');
select tests.debe_fallar(
  $$insert into friend_requests (from_user, to_user) select carla, beto from ids$$,
  'Ana no puede mandar una solicitud a nombre de Carla'
);
select tests.debe_fallar(
  $$insert into friend_requests (from_user, to_user) select ana, ana from ids$$,
  'Ana no puede mandarse una solicitud a sí misma'
);
select tests.afirmar(
  tests.filas($$update friend_requests set status = 'accepted'$$) = 0,
  'Ana no puede aceptar su propia solicitud'
);
select tests.afirmar(get_friend_virtus_stage((select beto from ids)) is null, 'sin amistad aceptada no se ve el rango de Beto');
-- Hallazgo: la política de insert no mira status. Alguien puede crear una
-- amistad ya aceptada sin que la otra persona diga que sí, y con eso ver su
-- rango Virtus o compartirle journals.
select tests.pendiente(
  tests.falla_con($$insert into friend_requests (from_user, to_user, status) select ana, dani, 'accepted' from ids$$),
  'Ana no puede crear una amistad ya aceptada con Dani'
);
-- Hallazgo: quien recibe una solicitud puede cambiar from_user al responder.
select tests.como_admin();
delete from friend_requests where to_user = (select dani from ids);
insert into friend_requests (from_user, to_user) select carla, ana from ids;
select tests.como((select ana from ids));
select tests.pendiente(
  tests.falla_con($$update friend_requests set from_user = (select dani from ids), status = 'accepted' where from_user = (select carla from ids)$$),
  'Ana no puede cambiar quién le mandó la solicitud'
);
select tests.como_admin();
delete from friend_requests where to_user = (select ana from ids);

select tests.como((select beto from ids));
select tests.afirmar((select count(*) from profiles) = 2, 'con una solicitud pendiente, Beto ve el perfil de Ana');
-- Hallazgo: la app rechaza con status 'rejected' (api.ts, respondToFriendRequest),
-- pero la base solo admite 'pending', 'accepted' y 'declined'.
select tests.pendiente(
  tests.funciona($$update friend_requests set status = 'rejected'$$),
  'Beto puede rechazar la solicitud de Ana como lo hace la app (status rejected)'
);
update friend_requests set status = 'accepted' where to_user = (select beto from ids);
select tests.afirmar(true, 'Beto acepta la solicitud de Ana');
select tests.afirmar(get_friend_virtus_stage((select ana from ids)) is not null, 'con amistad aceptada se ve el rango de Ana');

select tests.como((select carla from ids));
select tests.afirmar((select count(*) from friend_requests) = 0, 'Carla no ve las solicitudes de otros');
select tests.afirmar(get_friend_virtus_stage((select ana from ids)) is null, 'Carla no ve el rango de Ana');

-- Ágoras: Ana crea una y suma a Beto.
select tests.como((select ana from ids));
insert into agoras (id, name, owner_id) select agora_ana, 'Ágora de Ana', ana from ids;
select tests.afirmar(true, 'Ana crea su Ágora');
select tests.debe_fallar(
  $$insert into agoras (name, owner_id) select 'falsa', beto from ids$$,
  'Ana no puede crear un Ágora a nombre de Beto'
);
-- Hallazgo: la política agora_members_admin_insert lee agora_members dentro
-- de una política de agora_members. Postgres lo corta con «infinite recursion
-- detected in policy for relation agora_members»: nadie puede sumar miembros
-- (ni la dueña a sí misma al crear el Ágora, ni al aceptar una solicitud).
select tests.pendiente(
  tests.funciona($$insert into agora_members (agora_id, user_id, role) select agora_ana, ana, 'admin' from ids$$),
  'la dueña se suma como admin a su Ágora'
);
-- Para seguir probando, los miembros se crean como admin de la base.
select tests.como_admin();
insert into agora_members (agora_id, user_id, role) select agora_ana, ana, 'admin' from ids on conflict do nothing;
insert into agora_members (agora_id, user_id) select agora_ana, beto from ids;
select tests.como((select ana from ids));
insert into agora_messages (agora_id, author_id, message) select agora_ana, ana, 'Bienvenidos' from ids;

select tests.como((select beto from ids));
select tests.afirmar((select count(*) from agoras) = 1, 'un miembro ve su Ágora');
select tests.afirmar((select count(*) from agora_messages) = 1, 'un miembro lee los mensajes');
insert into agora_messages (agora_id, author_id, message) select agora_ana, beto, 'Gracias' from ids;
select tests.afirmar(true, 'un miembro escribe mensajes');
select tests.debe_fallar(
  $$insert into agora_messages (agora_id, author_id, message) select agora_ana, ana, 'suplantado' from ids$$,
  'un miembro no puede escribir a nombre de otro'
);
select tests.pendiente(
  tests.falla_con($$insert into agora_members (agora_id, user_id) select agora_ana, carla from ids$$),
  'un miembro común no puede sumar gente'
);
select tests.afirmar(
  tests.filas($$update agora_members set role = 'admin'$$) = 0,
  'un miembro común no puede hacerse admin'
);
select tests.afirmar(
  tests.filas($$delete from agoras$$) = 0,
  'un miembro no puede borrar el Ágora'
);
-- Mismo ciclo que arriba, ahora con agora_members_admin_delete.
select tests.pendiente(
  tests.funciona($$delete from agora_members where user_id = (select beto from ids)$$),
  'un miembro puede salir del Ágora'
);

select tests.como((select carla from ids));
select tests.afirmar((select count(*) from agoras) = 0, 'quien no es miembro no ve el Ágora');
select tests.afirmar((select count(*) from agora_messages) = 0, 'quien no es miembro no lee los mensajes');
select tests.debe_fallar(
  $$insert into agora_messages (agora_id, author_id, message) select agora_ana, carla, 'hola' from ids$$,
  'quien no es miembro no puede escribir'
);
select tests.pendiente(
  tests.falla_con($$insert into agora_members (agora_id, user_id) select agora_ana, carla from ids$$),
  'quien no es miembro no puede sumarse solo'
);
insert into agora_join_requests (agora_id, user_id) select agora_ana, carla from ids;
select tests.afirmar(true, 'quien no es miembro pide unirse');
select tests.debe_fallar(
  $$insert into agora_files (agora_id, uploader_id, file_name, storage_path) select agora_ana, carla, 'x.pdf', 'x' from ids$$,
  'quien no es miembro no puede subir archivos'
);
select tests.afirmar(
  tests.filas($$update agora_join_requests set status = 'accepted'$$) = 0,
  'quien pide unirse no puede aceptarse solo'
);

select tests.como((select ana from ids));
select tests.afirmar(
  tests.filas($$update agora_join_requests set status = 'accepted'$$) = 1,
  'la dueña acepta la solicitud de unirse'
);

rollback;

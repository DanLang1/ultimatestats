-- name: SharesTableBytes :one
select pg_total_relation_size('shared_payloads')::bigint;

-- name: InsertShare :exec
insert into shared_payloads (id, type, payload) values ($1, $2, $3);

-- name: ViewShare :one
update shared_payloads
set view_count = view_count + 1
where id = $1 and (expires_at is null or expires_at > now())
returning payload;

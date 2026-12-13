-- name: ListPublishedShowcaseGames :many
select id::text as id, game_id, game_type, title, description, tags, created_at, import_count
from showcase_games
where is_published
order by import_count desc, created_at desc;

-- name: GetPublishedShowcasePayload :one
select payload from showcase_games where id = sqlc.arg(id)::uuid and is_published;

-- name: RecordShowcaseImport :execrows
update showcase_games
set import_count = import_count + 1
where id = sqlc.arg(id)::uuid and is_published;

UPDATE orders SET upload_id=gen_random_uuid()::text,
  upload_expires=extract(epoch FROM created_at)::bigint + 86400,
  filename_expires=extract(epoch FROM now())::bigint + 604800,
  result_expires=extract(epoch FROM now())::bigint + 2592000;

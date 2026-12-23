UPDATE orders SET upload_id=lower(hex(randomblob(16))),
  upload_expires=unixepoch(created_at) + 86400,
  filename_expires=unixepoch() + 604800,
  result_expires=unixepoch() + 2592000;

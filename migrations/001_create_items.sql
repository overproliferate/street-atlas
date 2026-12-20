create table if not exists items (
  id text primary key,
  type text not null,
  title text not null,
  address text not null default '',
  lat double precision,
  lng double precision,
  status text not null default 'todo',
  status_reason text not null default '',
  requested_by text not null default '',
  added_by_agent text not null default '',
  items_to_get_or_do text not null default '',
  due_date text not null default '',
  notes text not null default '',
  tags text not null default '[]',
  extra text not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists items_type_idx on items (type);
create index if not exists items_status_idx on items (status);

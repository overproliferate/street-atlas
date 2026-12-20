create table if not exists devices (
  device_id text primary key,
  name text not null default '',
  lat double precision not null,
  lng double precision not null,
  heading double precision,
  speed double precision,
  accuracy double precision,
  battery double precision,
  seen_at timestamptz not null default now(),
  trail text not null default '[]',
  updated_at timestamptz not null default now()
);

create index if not exists devices_seen_idx on devices (seen_at);

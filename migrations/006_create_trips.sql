create table if not exists trips (
  id text primary key,
  date timestamptz not null default now(),
  destination_id text not null default '',
  destination_name text not null,
  origin_name text not null default '',
  distance_miles double precision not null default 0,
  duration_minutes double precision not null default 0,
  gallons_used double precision not null default 0,
  gas_price_per_gallon double precision not null default 0,
  gas_cost_usd double precision not null default 0,
  round_trip boolean not null default false,
  scope text not null default 'personal',
  business_tag text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists trips_date_idx on trips (date desc);
create index if not exists trips_scope_idx on trips (scope);
create index if not exists trips_destination_idx on trips (destination_name);

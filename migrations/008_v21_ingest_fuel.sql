create table if not exists device_allowlist (
  device_id text primary key,
  name text not null default '',
  status text not null default 'pending',
  token_hash text not null default '',
  token_hint text not null default '',
  last_seen timestamptz,
  last_result text not null default '',
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists device_allowlist_status_idx on device_allowlist (status);

alter table fuel_profile add column if not exists odometer_miles double precision not null default 0;
alter table fuel_profile add column if not exists primary_device_id text not null default 'example-phone';
alter table fuel_profile add column if not exists mpg_calibrated_at timestamptz;
alter table fuel_profile add column if not exists mpg_reset_at timestamptz;

create table if not exists gps_mileage_state (
  id text primary key,
  device_id text not null default '',
  last_lat double precision,
  last_lng double precision,
  last_accuracy double precision,
  last_seen timestamptz,
  trip_miles double precision not null default 0,
  updated_at timestamptz not null default now()
);

insert into gps_mileage_state (id)
values ('default')
on conflict (id) do nothing;

create table if not exists gps_mileage_days (
  day text primary key,
  miles double precision not null default 0,
  gallons double precision not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists fill_ups (
  id text primary key,
  filled_at timestamptz not null default now(),
  gallons double precision not null,
  price_per_gallon double precision,
  total_cost double precision,
  odometer_miles double precision,
  miles_since double precision,
  full_tank boolean not null default false,
  station_name text not null default '',
  computed_mpg double precision,
  scope text not null default 'personal',
  business_tag text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists fill_ups_filled_idx on fill_ups (filled_at desc);

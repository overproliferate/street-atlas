create table if not exists fuel_profile (
  id text primary key,
  vehicle_name text not null default '2007 Ford Focus',
  tank_capacity double precision not null default 14,
  avg_mpg double precision not null default 26,
  tank_percent double precision not null default 100,
  gallons_override double precision,
  mpg_override double precision,
  updated_at timestamptz not null default now()
);

insert into fuel_profile (id)
values ('default')
on conflict (id) do nothing;

create table if not exists fuel_prices (
  id text primary key,
  station_id text not null,
  name text not null default '',
  lat double precision,
  lng double precision,
  price_per_gallon double precision not null,
  grade text not null default 'regular',
  source text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists fuel_prices_station_idx on fuel_prices (station_id);
create index if not exists fuel_prices_grade_idx on fuel_prices (grade);

create table if not exists fuel_area_average (
  id text primary key,
  price_per_gallon double precision not null,
  grade text not null default 'regular',
  source text not null default '',
  updated_at timestamptz not null default now()
);

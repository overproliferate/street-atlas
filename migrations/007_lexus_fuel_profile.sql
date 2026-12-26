alter table fuel_profile add column if not exists city_mpg double precision not null default 22;
alter table fuel_profile add column if not exists highway_mpg double precision not null default 30;
alter table fuel_profile add column if not exists fuel_grade text not null default 'regular';
alter table fuel_profile add column if not exists octane_min double precision not null default 87;
alter table fuel_profile add column if not exists octane_max double precision not null default 87;

alter table fuel_profile alter column vehicle_name set default 'Example Sedan';
alter table fuel_profile alter column tank_capacity set default 15;
alter table fuel_profile alter column avg_mpg set default 25;

update fuel_profile
set
  vehicle_name = 'Example Sedan',
  tank_capacity = 15,
  avg_mpg = 25,
  city_mpg = 22,
  highway_mpg = 30,
  fuel_grade = 'regular',
  octane_min = 87,
  octane_max = 87,
  updated_at = now()
where id = 'default'
  and vehicle_name = '2007 Ford Focus'
  and tank_capacity = 14
  and avg_mpg = 26;

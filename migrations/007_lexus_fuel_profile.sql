alter table fuel_profile add column if not exists city_mpg double precision not null default 19;
alter table fuel_profile add column if not exists highway_mpg double precision not null default 27;
alter table fuel_profile add column if not exists fuel_grade text not null default 'premium';
alter table fuel_profile add column if not exists octane_min double precision not null default 91;
alter table fuel_profile add column if not exists octane_max double precision not null default 93;

alter table fuel_profile alter column vehicle_name set default '2008 Lexus ES 350';
alter table fuel_profile alter column tank_capacity set default 18.5;
alter table fuel_profile alter column avg_mpg set default 22.9;

update fuel_profile
set
  vehicle_name = '2008 Lexus ES 350',
  tank_capacity = 18.5,
  avg_mpg = 22.9,
  city_mpg = 19,
  highway_mpg = 27,
  fuel_grade = 'premium',
  octane_min = 91,
  octane_max = 93,
  updated_at = now()
where id = 'default'
  and vehicle_name = '2007 Ford Focus'
  and tank_capacity = 14
  and avg_mpg = 26;

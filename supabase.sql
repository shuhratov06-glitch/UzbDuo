-- Xavfsiz: mavjud jadvallarni o'chirmaydi va o'zgartirmaydi.
create table if not exists public.uzbduo_state (
  id int primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.uzbduo_state enable row level security; -- policy yo'q: faqat server (service_role) kira oladi

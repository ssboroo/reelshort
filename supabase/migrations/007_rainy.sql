-- Apply after 006. Private objects are only served by /api/play with signed URLs.
begin;
alter table public.progress add column updated_at timestamptz not null default now();
alter table public.episodes add column coins integer not null default 0 check(coins between 0 and 5000),
 add column captions text check(length(captions)<=90000),
 add column media_path text,
 add constraint paid_private check (coins=0 or (video_url is null and media_path is not null)),
 add constraint media_kind check(media_path is null or (video_url is null and media_path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(mp4|webm)$'));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('rainy-private','rainy-private',false,104857600,array['video/mp4','video/webm']);
create policy "rainy creator uploads" on storage.objects for insert to authenticated
 with check(bucket_id='rainy-private' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(mp4|webm)$' and split_part(name,'/',1)=auth.uid()::text);

create table public.submissions(
 id uuid primary key default gen_random_uuid(),
 creator uuid not null default auth.uid() references auth.users(id),
 series_id uuid references public.series(id), title text not null check(length(trim(title)) between 1 and 200),
 genre text not null, description text not null check(length(description)<=2500),
 poster_url text not null check(poster_url ~ '^https://'), episode_title text not null check(length(trim(episode_title)) between 1 and 200),
 number int not null check(number between 1 and 9999), media_path text unique not null check(media_path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(mp4|webm)$'),
 captions text check(length(captions)<=90000), coins int not null check(coins between 0 and 5000),
 state text not null default 'pending' check(state in ('pending','approved','rejected')),
 created_at timestamptz not null default now());
alter table public.submissions enable row level security;
create policy "own submissions" on public.submissions for select to authenticated using (creator=auth.uid() or public.is_admin());
create policy "creator submits" on public.submissions for insert to authenticated with check(
 creator=auth.uid() and state='pending' and split_part(media_path,'/',1)=auth.uid()::text);
grant insert,select on public.submissions to authenticated;

create function public.review_submission(item uuid, accept boolean) returns void
language plpgsql security definer set search_path='' as $$
declare s public.submissions; sid uuid;
begin
 if not public.is_admin() then raise exception 'Admin required'; end if;
 select * into strict s from public.submissions where id=item and state='pending' for update;
 sid:=s.series_id;
 if accept then
  if not exists(select 1 from storage.objects where bucket_id='rainy-private' and name=s.media_path) then raise exception 'Missing file'; end if;
  if sid is null then
   insert into public.series(title,genre,description,poster_url,published) values(s.title,s.genre,s.description,s.poster_url,true) returning id into sid;
  end if;
  insert into public.episodes(series_id,number,title,coins,captions,media_path,published)
   values(sid,s.number,s.episode_title,s.coins,s.captions,s.media_path,true);
 end if;
 update public.submissions set state=case when accept then 'approved' else 'rejected' end,series_id=sid where id=item;
end $$;

create table public.wallets(user_id uuid primary key references auth.users(id),balance int not null default 0 check(balance>=0),vip_until timestamptz);
create table public.orders(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),
 product text not null,amount int not null check(amount>0),days int not null default 0, coins int not null default 0,
 check ((days>0 and coins=0) or (coins>0 and days=0)),
 invoice text unique,payment text unique,paid_at timestamptz,created_at timestamptz not null default now());
create table public.unlocks(
 user_id uuid references auth.users(id),episode_id uuid references public.episodes(id) on delete cascade,
 coins integer not null,created_at timestamptz default now(),primary key(user_id,episode_id));
create table public.series_passes(
 user_id uuid references auth.users(id),series_id uuid references public.series(id) on delete cascade,
 coins int not null,created_at timestamptz default now(),primary key(user_id,series_id));
alter table public.wallets enable row level security;
alter table public.orders enable row level security;
alter table public.unlocks enable row level security;
alter table public.series_passes enable row level security;
create policy "wallet read" on public.wallets for select to authenticated using(user_id=auth.uid());
create policy "own orders" on public.orders for select to authenticated using(user_id=auth.uid());
create policy "own unlocks" on public.unlocks for select to authenticated using(user_id=auth.uid());
create policy "own passes" on public.series_passes for select to authenticated using(user_id=auth.uid());
revoke all on public.wallets,public.orders,public.unlocks,public.series_passes from public,anon,authenticated;
grant select on public.wallets,public.orders,public.unlocks,public.series_passes to authenticated;
grant all on public.orders,public.wallets,public.unlocks,public.series_passes to service_role;
grant select on public.series,public.episodes,public.submissions to service_role;

-- Only trusted server code calls this after rechecking the invoice with QPay.
create function public.settle_order(order_id uuid,invoice_id text,payment_id text,amount_paid int) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders;
begin
 select * into strict o from public.orders where id=order_id and invoice=invoice_id and amount=amount_paid for update;
 if o.paid_at is not null then return; end if;
 if coalesce(payment_id,'')='' then raise exception 'Payment required'; end if;
 update public.orders set paid_at=now(),payment=payment_id where id=o.id;
 insert into public.wallets(user_id) values(o.user_id) on conflict do nothing;
 update public.wallets set balance=balance+o.coins,
 vip_until=case when o.days>0 then greatest(coalesce(vip_until,now()),now())+o.days*interval '1 day' else vip_until end
 where user_id=o.user_id;
end $$;
revoke all on function public.settle_order(uuid,text,text,int) from public,anon,authenticated;
grant execute on function public.settle_order(uuid,text,text,int) to service_role;

create function public.unlock_content(target uuid,whole boolean default false) returns int
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); w public.wallets; e public.episodes; cost int;
begin
 select * into strict w from public.wallets where user_id=uid for update;
 select * into strict e from public.episodes where id=target and published and series_id in (select id from public.series where published);
 if w.vip_until>now() or exists(select from public.series_passes where user_id=uid and series_id=e.series_id) then return w.balance; end if;
 if whole then
  cost:=49;
  if not exists(select from public.episodes where series_id=e.series_id and published and coins>0) then raise exception 'No premium episodes'; end if;
  insert into public.series_passes values(uid,e.series_id,cost,now());
 else
  if e.coins=0 or exists(select from public.unlocks where user_id=uid and episode_id=e.id) then return w.balance; end if;
  cost:=e.coins;
  insert into public.unlocks values(uid,e.id,cost,now());
 end if;
 if w.balance<cost then raise exception 'Insufficient coins'; end if;
 update public.wallets set balance=balance-cost where user_id=uid;
 return w.balance-cost;
end $$;

create function public.rainy_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Admin required'; end if;
 return jsonb_build_object('users',(select count(*) from auth.users),'views',(select count(*) from public.progress where seconds>0),
  'income',(select coalesce(sum(amount),0) from public.orders where paid_at is not null),'orders',(select count(*) from public.orders where paid_at is not null),
  'episodes',(select count(*) from public.episodes),'pending',(select count(*) from public.submissions where state='pending'));
end $$;
revoke all on function public.review_submission(uuid,boolean),public.unlock_content(uuid,boolean),public.rainy_stats() from public,anon;
grant execute on function public.review_submission(uuid,boolean),public.unlock_content(uuid,boolean),public.rainy_stats() to authenticated;
commit;

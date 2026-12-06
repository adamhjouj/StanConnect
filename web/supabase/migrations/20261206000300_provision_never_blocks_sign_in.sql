-- A setup that cannot apply, say because the project has no active circle yet, stays saved for the next link
-- instead of failing the Instagram sign-in that triggered it.
create or replace function sc_instagram_private.apply_provision_on_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform sc_instagram_private.apply_provision(new.user_id, new.handle);
  exception when others then
    raise warning 'Account setup for @% did not apply (%)', new.handle, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function sc_instagram_private.apply_provision_on_link() from public, anon, authenticated, service_role;

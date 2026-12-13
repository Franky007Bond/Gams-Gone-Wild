-- REQ-003: the server-side client uses the service role (invite-code lookup, member admission,
-- seeding, badge awards, analytics counting, recap records). On a hosted project the role can end
-- up without table privileges, which fails with 42501. Grant them explicitly.
-- service_role is used only on the server (SC-004). anon and authenticated are not touched here.

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables, sequences, and functions added by later migrations get the same access.
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant all on sequences to service_role;
alter default privileges for role postgres in schema public grant execute on functions to service_role;

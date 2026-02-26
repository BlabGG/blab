DROP INDEX idx_roles_position ON roles;
DROP INDEX idx_role_members_user_id ON role_members;
DROP TABLE IF EXISTS role_members;
DROP TABLE IF EXISTS roles;

CREATE TABLE IF NOT EXISTS roles (
    id                          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name                        VARCHAR(255) NOT NULL,
    color                       VARCHAR(50) NOT NULL DEFAULT '',
    icon                        VARCHAR(255) NOT NULL DEFAULT '',
    position                    INT NOT NULL DEFAULT 0,
    display_separately          TINYINT NOT NULL DEFAULT 0,
    mentionable                 TINYINT NOT NULL DEFAULT 0,
    is_system                   TINYINT NOT NULL DEFAULT 0,
    perm_manage_channels        TINYINT NOT NULL DEFAULT 0,
    perm_manage_server_settings TINYINT NOT NULL DEFAULT 0,
    perm_manage_roles           TINYINT NOT NULL DEFAULT 0,
    perm_manage_messages        TINYINT NOT NULL DEFAULT 0,
    created_at                  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS role_members (
    role_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    PRIMARY KEY (role_id, user_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE INDEX idx_role_members_user_id ON role_members(user_id);
CREATE INDEX idx_roles_position ON roles(position);

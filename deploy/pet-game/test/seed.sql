CREATE TABLE family_users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, status text, pin_hash text, mc_java_uuid uuid, mc_bedrock_uuid uuid);
INSERT INTO family_users(name,status,pin_hash,mc_java_uuid) VALUES
 ('Carter','ready','h1','11111111-1111-4111-8111-111111111111'),
 ('Stranger','ready','h2','22222222-2222-4222-8222-222222222222');

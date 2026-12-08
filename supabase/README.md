# Configuración de Supabase

1. En **SQL Editor** del panel de Supabase, abre una consulta nueva, pega el contenido de
   [la migración inicial](migrations/20261208000000_init.sql) y ejecútala una vez. Si usas la CLI,
   vincula el proyecto con `supabase link --project-ref <referencia>` y aplica la migración con
   `supabase db push`.
2. En **Authentication**, habilita el proveedor **Email**, el registro con correo y contraseña
   y configura la longitud mínima de contraseña en 8. Si habilitas **Confirm email**, la cuenta
   se activa desde el enlace recibido y el documento se crea al iniciar la primera sesión.
3. En **Authentication → URL Configuration**, establece **Site URL** en la URL de producción
   de Vercel. Configura las variables públicas según el [README del proyecto](../README.md).

## Copia de seguridad semanal

El flujo [`respaldo-semanal.yml`](../.github/workflows/respaldo-semanal.yml) de GitHub Actions
exporta cada lunes a las 08:00 UTC los roles, el esquema y los datos con `supabase db dump`.
Cifra el paquete con AES-256 y lo guarda como artefacto del flujo durante 35 días. El repositorio
es público, así que el respaldo nunca se sube sin cifrar ni se versiona en git.

### Configuración (una sola vez)

1. En Supabase, botón **Connect** → **Connection string** → **Session pooler**. Copia la URI y
   reemplaza `[YOUR-PASSWORD]` por la contraseña de la base de datos (si no la conoces,
   restablécela en **Project Settings → Database**). GitHub Actions no tiene IPv6, por eso se usa
   el *session pooler* y no la conexión directa.
2. En GitHub, **Settings → Secrets and variables → Actions → New repository secret**, crea:
   - `SUPABASE_DB_URL`: la URI del paso anterior.
   - `BACKUP_PASSPHRASE`: una frase larga para cifrar los respaldos. Guárdala en un lugar seguro:
     sin ella los respaldos no se pueden abrir.

### Ejecutarlo a mano

En GitHub, **Actions → Respaldo semanal de Supabase → Run workflow**. Al terminar, el resumen de la
ejecución muestra el artefacto `respaldo-AAAA-MM-DD` con el archivo `.tar.gz.enc` y su suma SHA-256.

### Restaurar

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in respaldo-AAAA-MM-DD.tar.gz.enc -out respaldo.tar.gz
tar -xzf respaldo.tar.gz
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file respaldo/roles.sql --file respaldo/esquema.sql \
  --command 'SET session_replication_role = replica' --file respaldo/datos.sql \
  --dbname "<URI de la base de destino>"
```

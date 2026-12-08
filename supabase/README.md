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

Desde la CLI vinculada al proyecto, exporta el esquema y los datos de la aplicación cada semana.
Guarda las copias en una ubicación privada con acceso restringido.

```sh
supabase db dump --linked --schema public --file esquema.sql
supabase db dump --linked --schema public --data-only --file datos.sql
```

Para respaldar también las cuentas de Auth, usa las copias de seguridad del proyecto de Supabase.

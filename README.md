# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Despliegue en Vercel

Aplica primero la [migración de Supabase](supabase/README.md). En el proyecto de Vercel, configura
`VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con la URL del proyecto y su clave pública anon.
El comando de compilación es `npm run build`. Nitro selecciona el preset `vercel` automáticamente
en Vercel. Para generar la misma salida en local, ejecuta el comando con `NITRO_PRESET=vercel`.

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

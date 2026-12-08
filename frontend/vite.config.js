// This file is the main configuration file for Vite, a build tool that aims to provide a faster 
// and leaner development experience for modern web projects. 
// It is used to define various settings and plugins that Vite will use during the 
// build and development process.

// Acts as the entry point for Vite's configuration, allowing developers 
// to customize the behavior of the build tool according to their project's needs.

// Generates the frontend server and allows the frontend to use React,
//  a popular JavaScript library for building user interfaces, by including the necessary plugin.

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api/conversations': 'http://localhost:3004',
      '/api/messages': 'http://localhost:3004',
      '/api/sessions': 'http://localhost:3006',
      '/api/calls': 'http://localhost:3005',
      '/api/notifications': 'http://localhost:3003',
      '/api/users': 'http://localhost:3002',
      '/api': 'http://localhost:3001',
    },
  },
})

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import axios from 'axios'
axios.interceptors.request.use(config=>{
  if(config.url?.startsWith('/api/')){
    const token=JSON.parse(localStorage.getItem('shashyaSetuUser')||'null')?.token
    if(token && !config.headers.Authorization) config.headers.Authorization='Bearer '+token
  }
  return config
})
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

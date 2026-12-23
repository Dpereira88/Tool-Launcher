import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Widget from './Widget.jsx';
import './styles.css';

// ?widget=1 -> the second window (buttons only)
const isWidget = new URLSearchParams(window.location.search).has('widget');
createRoot(document.getElementById('root')).render(isWidget ? <Widget /> : <App />);

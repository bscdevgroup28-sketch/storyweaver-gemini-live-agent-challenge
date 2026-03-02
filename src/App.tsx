/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route } from 'react-router';
import Home from './pages/Home';
import Generate from './pages/Generate';
import Story from './pages/Story';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/generate" element={<Generate />} />
        <Route path="/story/:id" element={<Story />} />
      </Routes>
    </BrowserRouter>
  );
}

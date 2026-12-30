import React from 'react';

const studentFeatures = [
  ['Attendance', 'Review your daily and monthly attendance, including Hifz attendance.'],
  ['Leave requests', 'Submit a leave request and follow its status from your account.'],
  ['Class contacts', 'Find your class teacher and allotted Muhaffiz contact details.'],
  ['Updates', 'Read madrasa announcements and view shared student resources.']
];

const previews = [
  { src: '/student-dashboard.svg', alt: 'Student dashboard screen preview', title: 'Your student dashboard' },
  { src: '/student-attendance.svg', alt: 'Student attendance screen preview', title: 'Attendance history' },
  { src: '/student-leaves.svg', alt: 'Student leave screen preview', title: 'Leave requests' }
];

export default function AppLanding() {
  return (
    <main className="app-glass fixed inset-0 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-gradient-to-br from-slate-100 via-blue-50 to-amber-50 text-slate-900 [webkit-overflow-scrolling:touch]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4">
          <img src="/logo.png" alt="" width="44" height="44" className="h-11 w-11 object-contain" />
          <div>
            <p className="font-bold tracking-wide">KCH Connect</p>
            <p className="text-xs text-slate-500">Madrasa Wajihiyah Khachroad</p>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">For students and families</p>
          <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">Your madrasa updates, in one place.</h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">Check your attendance, follow leave requests, see class contacts, and keep up with announcements from your phone.</p>
          <a href="/KCH-Connect.apk" download className="mt-8 inline-flex items-center gap-3 rounded-xl border border-madrasa-gold/50 bg-madrasa-gold/80 px-6 py-3.5 font-bold text-madrasa-blue shadow-lg shadow-madrasa-blue/15 backdrop-blur-md hover:bg-madrasa-gold">
            <i className="fa-solid fa-download" aria-hidden="true"></i>
            Download KCH-Connect.apk
          </a>
          <p className="mt-3 text-xs text-slate-500">Android app package download</p>
        </div>
        <div className="rounded-3xl border border-madrasa-gold/30 bg-madrasa-blue/75 p-6 text-white shadow-2xl backdrop-blur-xl">
          <p className="text-sm font-semibold text-emerald-200">Student features</p>
          <ul className="mt-4 space-y-4">
            {studentFeatures.map(([title, detail]) => (
              <li key={title} className="flex gap-3">
                <span className="mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border border-madrasa-gold/30 bg-madrasa-gold/20 text-madrasa-lightgold backdrop-blur-sm"><i className="fa-solid fa-check text-xs" aria-hidden="true"></i></span>
                <span><strong className="block">{title}</strong><span className="text-sm text-slate-300">{detail}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-16">
        <h2 className="text-2xl font-bold">Student app preview</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {previews.map(preview => (
            <figure key={preview.src} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <img src={preview.src} alt={preview.alt} width="720" height="520" className="aspect-[18/13] w-full object-cover" />
              <figcaption className="px-4 py-3 font-semibold">{preview.title}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-2xl font-bold">Install the Android app</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              'Tap Download KCH-Connect.apk and wait for the download to finish.',
              'Open the downloaded APK. If prompted, allow your browser to install apps from this source.',
              'Choose Install, then open KCH Connect and sign in with the account details provided to you.'
            ].map((step, index) => (
              <li key={step} className="rounded-2xl border border-slate-200 p-5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-madrasa-gold/30 bg-madrasa-gold/20 font-bold text-madrasa-blue backdrop-blur-sm">{index + 1}</span>
                <p className="mt-4 leading-7 text-slate-600">{step}</p>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-sm text-slate-500">Only install the APK from an official KCH Connect source. You can also use the student portal in your browser.</p>
        </div>
      </section>

      <footer className="py-7 text-center text-sm text-slate-500">KCH Connect · Madrasa Wajihiyah Khachroad</footer>
    </main>
  );
}

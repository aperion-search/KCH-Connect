.. figure:: logo/logo.png
   :alt: KCH Connect
   :width: 100%
   :align: center

KCH Connect
===========

KCH Connect is a student portal for Madrasa Wajihiyah Khachroad. Students
can use it on a phone or computer to review their personal information,
attendance, Hifz progress, leave requests, and class contacts.

Student Features
----------------

- **Personal dashboard**: Review your name, ITS ID, class, division,
  contact information, Arabic name, and Hifz status in one place.
- **Attendance history**: Check daily and monthly attendance records.
  The separate Hifz Attendance view shows Hifz attendance records.
- **Leave requests**: Submit a leave request and follow its status from
  the student account.
- **Class contacts**: Find the class teacher and allotted Muhaffiz contact
  details when they are available.
- **Madrasa updates**: Read announcements and view shared gallery items.
- **Password and profile photo**: Change the account password after
  signing in and update the student profile photo.
- **Responsive access**: Use the student portal from a mobile browser or
  a desktop browser.

Student App Screens
-------------------

The project includes the following student-screen previews:

.. image:: frontend/public/student-dashboard.svg
   :alt: Student dashboard preview
   :width: 240

.. image:: frontend/public/student-attendance.svg
   :alt: Student attendance preview
   :width: 240

.. image:: frontend/public/student-leaves.svg
   :alt: Student leave requests preview
   :width: 240

Getting Started
---------------

Prerequisites
~~~~~~~~~~~~~

- Node.js (v18 or higher recommended)
- npm

Installation
~~~~~~~~~~~~

1. Install the project dependencies:

   .. code:: bash

      npm install
      cd frontend
      npm install
      cd ..

2. Configure the environment variables required by your deployment in a
   root-level ``.env`` file. Do not commit credentials or secrets.

3. Build the web client and start the server:

   .. code:: bash

      cd frontend
      npm run build
      cd ..
      node server.js

4. Open ``http://localhost:3000`` and sign in using the student account
   details provided to you.

Student App Installation
~~~~~~~~~~~~~~~~~~~~~~~~

The student landing page is available at ``/app`` and includes an Android
installation guide. To install the Android app, download the official
``KCH-Connect.apk`` file when it is published, open it on your device,
allow installation from that source if Android asks, and complete the
installation. Only install APK files from an official KCH Connect source.

Project Structure
-----------------

- ``server.js`` — Express server and student portal API.
- ``sync.js`` — Mega Cloud Storage synchronization.
- ``frontend/`` — React single-page application.
- ``data/`` — Local application data storage.
- ``public/uploads/`` — Uploaded media files.

License
-------

This project is licensed under the MIT License.

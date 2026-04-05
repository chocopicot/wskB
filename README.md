# Nomad Tour - REST API

Бэкенд для туристического приложения. Node.js + Express, база MySQL, загрузка фото через Multer.

## Стек

- Node.js / Express.js
- MySQL
- Multer

## Структура

```
moduleB/
├── src/
│   ├── index.js
│   ├── lib/
│   │   ├── db.js         # пул соединений mysql
│   │   └── poi.js        # конвертация координат lat/lng в x/y
│   ├── middleware/
│   │   ├── auth.js       # мидлвар авторизации
│   │   └── upload.js     # multer
│   └── routes/
│       ├── auth.js
│       ├── place.js
│       ├── schedule.js
│       └── route.js
├── public/images/
├── db-dump/
│   └── database.sql
└── package.json
```

## Запуск

**1. Создать БД и залить дамп**

```bash
mysql -u root -p < db-dump/database.sql
```

**2. Настроить БД**

В `src/lib/db.js` прописать свои данные:

```js
user: 'root',
password: 'your_password',
database: 'nomad_tour',
```

**3. Установить зависимости и запустить**

```bash
npm install
npm run dev     # разработка
# или
npm start       # прод
```

Сервер поднимается на `http://localhost:3000`

---

## Эндпоинты

### Авторизация

`POST /v1/auth/login` — получить токен  
`GET /v1/auth/logout` — выйти

Пример запроса:

```json
{ "username": "admin", "password": "adminpass" }
```

Ответ:

```json
{ "token": "sha1...", "role": "ADMIN" }
```

Токен передаётся в заголовке: `Authorization: Bearer <token>`

---

### Places

| Метод  | URL             | Роль  |
| ------ | --------------- | ----- |
| GET    | `/v1/place`     | USER  |
| GET    | `/v1/place/:id` | USER  |
| POST   | `/v1/place`     | ADMIN |
| PUT    | `/v1/place/:id` | ADMIN |
| DELETE | `/v1/place/:id` | ADMIN |

POST и PUT принимают `multipart/form-data`. Поля: `name`, `type`, `latitude`, `longitude`, `open_time`, `close_time`, `description`, `image`.

### Schedule

Всё только для ADMIN: GET / POST `/v1/schedule`, PUT / DELETE `/v1/schedule/:id`

### Route

```
GET /v1/route/search/:from/:to
GET /v1/route/search/:from/:to/:departure_time
POST /v1/route/selection
```

Пример тела для selection:

```json
{
  "from_place_id": 2,
  "to_place_id": 10,
  "schedule_ids": [1, 2, 6]
}
```

---

## Дефолтные пользователи

| Username | Password  | Role  |
| -------- | --------- | ----- |
| admin    | adminpass | ADMIN |
| user1    | user1pass | USER  |
| user2    | user2pass | USER  |

## Изображения

Лежат в `public/images/`, отдаются по `http://localhost:3000/images/<filename>`

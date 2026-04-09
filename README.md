# X Clone with ScyllaDB
Öğrenci: Hamza Çakmakçı
Okul No: 23080410037

## 1. Proje Açıklaması
Bu proje, ScyllaDB backend ve Node.js Express API kullanılarak geliştirilmiş bir X (Twitter) klonudur. Proje, ScyllaDB'nin Wide Column Store yetenekleri için counter tabloları, query-driven veri modellemesi ve bucketing pratiklerini içermektedir.

## 2. Hızlı Başlangıç
Projeyi test etmek için aşağıdaki adımları kullanabilirsiniz:

```bash
git clone https://github.com/your-username/x-clone-scylla
cd x-clone-scylla
docker compose up -d --build
```
Not: ScyllaDB'nin tam olarak ayağa kalkması 30-40 saniye sürebilir, ardından backend sağlıklı olarak dönecektir.

## 3. API Endpoint Listesi
- `POST /register`: Yeni kullanıcı kaydı. Body: { username, display_name, bio }
- `GET /users/:username`: Kullanıcı profilini döndürür.
- `POST /tweets`: Yeni tweet atar. Body: { user_id, content }
- `GET /users/:username/tweets`: Kullanıcının tweetlerini listeler.
- `GET /timeline/:user_id`: Kullanıcının takip ettikleri kişilerin tweetlerinden oluşan feed.
- `POST /follow`: Kullanıcı takibi. Body: { follower_id, followee_id }
- `POST /tweets/:tweet_id/like`: Tweeti beğenir.
- `GET /tweets/:tweet_id/likes`: Tweetin beğeni sayısını döndürür.
- `GET /hashtags/:tag`: Belirli bir hashtage ait tweetleri döner. Optional Query: ?date=YYYY-MM-DD
- `GET /health`: DB ve uygulama durumunu kontrol eder.

## 4. ScyllaDB Şema Açıklaması
- `users` ve `users_by_username`: Kullanıcıları ID ve Username'e göre arayabilmek için.
- `tweets_by_user`: Kullanıcı profilindeki timeline'ı oluşturmak için partition key (user_id), clustering key (tweet_id DESC).
- `home_timeline`: User feed altyapısı (Fanout-on-write).
- `following` / `followers`: İki yönden de sorgulayabilmek için denormalize edilen takipçi yapısı.
- `tweets_by_hashtag`: Bucketing (günlük ayrı partition) yaklaşımıyla hot partitionları engelleyen hashtag query tablosu.
- `tweet_likes`: Atomik okuma/yazma artışı için `COUNTER` tipi. Alan sadece sayaçtan ibarettir.

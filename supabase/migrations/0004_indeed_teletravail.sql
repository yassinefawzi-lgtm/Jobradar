-- Indeed : lieu « Télétravail » seul = poste 100 % à distance (enregistré à tort comme une ville inconnue).
update jobs set remote = 'total', zone = 'teletravail', city = null, updated_at = now()
where lower(city) = 'télétravail' and lat is null;

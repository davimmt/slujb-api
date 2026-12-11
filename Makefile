IMAGE_NAME = slujb-api
PORT = 8080

.PHONY: help build run stop shell test clean

help:
	@echo "Comandos disponíveis:"
	@echo "  make build  - Gera a imagem (valida spec e dados)"
	@echo "  make run    - Sobe o container em http://localhost:$(PORT)"
	@echo "  make test   - Build + run + smoke test + stop"
	@echo "  make stop   - Para o container"
	@echo "  make shell  - Shell dentro do container"
	@echo "  make clean  - Remove a imagem"

build:
	docker build -t $(IMAGE_NAME) .

run: stop
	docker run -d --rm --name $(IMAGE_NAME) -p $(PORT):8080 $(IMAGE_NAME)

stop:
	docker stop $(IMAGE_NAME) >/dev/null 2>&1 || true

test: build run
	@sleep 1
	docker exec $(IMAGE_NAME) node scripts/smoke.mjs; status=$$?; \
	$(MAKE) stop; exit $$status

shell:
	docker exec -it $(IMAGE_NAME) sh

clean:
	docker rmi $(IMAGE_NAME)

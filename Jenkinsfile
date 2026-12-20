pipeline {
    agent any

    environment {
        ENV_FILE = '/opt/buildtrack/.env'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Load Environment') {
            steps {
                sh '''
                    if [ ! -f "$ENV_FILE" ]; then
                        echo "ERROR: $ENV_FILE not found on server. Create it from .env.example first."
                        exit 1
                    fi
                    cp "$ENV_FILE" .env
                '''
            }
        }

        stage('Build Docker Images') {
            steps {
                sh 'docker compose build'
            }
        }

        stage('Deploy') {
            steps {
                sh '''
                    docker compose up -d --remove-orphans
                    docker image prune -f
                '''
            }
        }
    }

    post {
        always {
            sh 'rm -f .env'
        }
        success {
            echo 'BuildTrack deployed successfully!'
        }
        failure {
            echo 'Deployment failed. Check Jenkins console logs.'
        }
    }
}
